<?php

namespace App\Http\Controllers;

use App\Models\Debt;
use App\Models\Client;
use App\Models\Order;
use App\Models\OrderEvent;
use App\Notifications\AppNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class DebtController extends Controller
{
    public function index()
    {
        $debts = Debt::where('user_id', Auth::id())
            ->with(['client', 'order'])
            ->latest()
            ->get();
        return response()->json($debts);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'client_id' => 'nullable|exists:clients,id',
            'order_id' => 'nullable|exists:orders,id',
            'amount' => 'required|numeric|min:0',
            'notes' => 'nullable|string',
            'status' => 'nullable|in:unpaid,partial,paid',
        ]);

        return DB::transaction(function () use ($validated) {
            // Tenant isolation: a user may only create a debt against their OWN client/order.
            $client = null;
            if (isset($validated['client_id'])) {
                $client = Client::where('user_id', Auth::id())->lockForUpdate()->find($validated['client_id']);
                if (!$client) {
                    return response()->json(['message' => 'العميل غير مملوك لهذا الحساب'], 403);
                }
            }
            if (isset($validated['order_id'])) {
                $ownsOrder = Order::where('user_id', Auth::id())->where('id', $validated['order_id'])->exists();
                if (!$ownsOrder) {
                    return response()->json(['message' => 'الطلب غير مملوك لهذا الحساب'], 403);
                }
            }

            $debt = Debt::create([
                'user_id' => Auth::id(),
                ...$validated
            ]);

            if ($client) {
                $client->increment('current_debt', $validated['amount']);
                $client->increment('balance_due', $validated['amount']);
            }

            Auth::user()->notify(new AppNotification(
                'debt_created',
                'دين جديد',
                'تم تسجيل دين بقيمة ' . number_format($validated['amount'], 0) . ' د.ع على العميل ' . ($client->name ?? ''),
                '/debt'
            ));

            return response()->json($debt->load(['client', 'order']), 201);
        });
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'client_id' => 'nullable|exists:clients,id',
            'order_id' => 'nullable|exists:orders,id',
            'amount' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string',
            'status' => 'nullable|in:unpaid,partial,paid',
        ]);

        return DB::transaction(function () use ($validated, $id) {
            $debt = Debt::where('user_id', Auth::id())->lockForUpdate()->find($id);
            if (!$debt) {
                return response()->json(['message' => 'Unauthorized'], 403);
            }

            // Tenant isolation: a new client/order must belong to the caller.
            if (!empty($validated['client_id'])
                && !Client::where('user_id', Auth::id())->where('id', $validated['client_id'])->exists()) {
                return response()->json(['message' => 'العميل غير مملوك لهذا الحساب'], 403);
            }
            if (!empty($validated['order_id'])
                && !Order::where('user_id', Auth::id())->where('id', $validated['order_id'])->exists()) {
                return response()->json(['message' => 'الطلب غير مملوك لهذا الحساب'], 403);
            }

            $oldAmount = (float) $debt->amount;
            $oldClientId = $debt->client_id;
            $newClientId = array_key_exists('client_id', $validated) ? $validated['client_id'] : $oldClientId;
            $newAmount = isset($validated['amount']) ? (float) $validated['amount'] : $oldAmount;

            $changed = ($newClientId != $oldClientId) || ($newAmount != $oldAmount);

            if ($changed) {
                if ($oldClientId) {
                    $old = Client::where('user_id', Auth::id())->lockForUpdate()->find($oldClientId);
                    if ($old) {
                        $old->decrement('current_debt', $oldAmount);
                        $old->decrement('balance_due', $oldAmount);
                    }
                }
                if ($newClientId) {
                    $new = Client::where('user_id', Auth::id())->lockForUpdate()->find($newClientId);
                    if ($new) {
                        $new->increment('current_debt', $newAmount);
                        $new->increment('balance_due', $newAmount);
                    }
                }
            }

            $debt->update($validated);

            return response()->json($debt->load(['client', 'order']));
        });
    }

    public function destroy($id)
    {
        return DB::transaction(function () use ($id) {
            $debt = Debt::where('user_id', Auth::id())->lockForUpdate()->find($id);
            if (!$debt) {
                return response()->json(['message' => 'Unauthorized'], 403);
            }

            if ($debt->client_id) {
                $client = Client::where('user_id', Auth::id())->lockForUpdate()->find($debt->client_id);
                if ($client) {
                    $client->decrement('current_debt', $debt->amount);
                    $client->decrement('balance_due', $debt->amount);
                }
            }

            $debt->delete();

            return response()->json(['message' => 'Debt deleted']);
        });
    }

    public function orderDebts()
    {
        $orders = Order::with('client')
            ->where(function ($query) {
                $query->where('drug_store_id', Auth::id())
                    ->orWhere('pharmacy_id', Auth::id())
                    ->orWhere('cashier_id', Auth::id())
                    ->orWhere('supplier_id', Auth::id());
            })
            ->whereIn('payment_method', ['credit', 'partial'])
            ->whereNotIn('status', ['returned', 'rejected', 'cancelled'])
            ->latest()
            ->get();

        return response()->json($orders->map(function (Order $order) {
            $due = max(0, (float) $order->due_amount);
            $paid = max(0, (float) $order->amount_paid);
            return [
                'id' => 'order_' . $order->id,
                'type' => 'order',
                'order_id' => $order->id,
                'client_id' => $order->client_id,
                'client' => $order->client,
                'amount' => $due,
                'total_amount' => (float) $order->total_amount,
                'amount_paid' => $paid,
                'status' => $due <= 0 ? 'paid' : ($paid > 0 ? 'partial' : 'unpaid'),
                'notes' => $order->customer_name
                    ? 'فاتورة رقم ' . $order->id . ' - ' . $order->customer_name
                    : 'فاتورة رقم ' . $order->id,
                'created_at' => $order->created_at,
            ];
        }));
    }

    public function payOrderDebt(Request $request, $orderId)
    {
        $request->validate([
            'amount' => 'required|numeric|gt:0',
        ]);

        return DB::transaction(function () use ($request, $orderId) {
            $order = Order::lockForUpdate()->findOrFail($orderId);

            $parties = [
                (int) $order->drug_store_id,
                (int) $order->pharmacy_id,
                (int) $order->cashier_id,
                (int) $order->supplier_id,
            ];
            if (!in_array((int) Auth::id(), $parties, true)) {
                return response()->json(['message' => 'Unauthorized'], 403);
            }

            if (in_array($order->status, ['returned', 'rejected', 'cancelled'], true)) {
                return response()->json(['message' => 'لا يمكن تسجيل دفعة على هذه الفاتورة.'], 400);
            }

            $pay = (float) $request->input('amount');
            $currentDue = max(0, (float) $order->due_amount);

            if ($pay > $currentDue) {
                return response()->json(['message' => 'المبلغ المدفوع أكبر من المتبقي على الفاتورة.'], 422);
            }

            $paid = max(0, (float) $order->amount_paid) + $pay;
            $remaining = max(0, $currentDue - $pay);

            if ($order->client_id && $pay > 0) {
                // Only touch a client that belongs to one of the order's parties.
                $owners = array_values(array_filter(array_merge($parties, [(int) $order->user_id])));
                $client = Client::lockForUpdate()
                    ->whereIn('user_id', $owners)
                    ->find($order->client_id);
                if ($client) {
                    $client->decrement('current_debt', $pay);
                    $client->decrement('balance_due', $pay);
                }
            }

            $order->update([
                'amount_paid' => $paid,
                'due_amount' => $remaining,
            ]);

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => Auth::id(),
                'event_type' => 'debt_payment',
                'note' => 'تم تسجيل دفعة بقيمة ' . number_format($pay, 2) . ' على الفاتورة رقم ' . $order->id,
                'meta' => ['amount' => $pay, 'remaining' => $remaining],
            ]);

            return response()->json($order->load(['client', 'events.user']));
        });
    }
}
