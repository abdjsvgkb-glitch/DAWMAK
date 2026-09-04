<?php

namespace App\Http\Controllers;

use App\Models\Debt;
use App\Models\Client;
use App\Models\Order;
use App\Models\OrderEvent;
use App\Notifications\AppNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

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

        // Tenant isolation: a user may only create a debt against their OWN client.
        $client = null;
        if (isset($validated['client_id'])) {
            $client = Client::where('user_id', Auth::id())->find($validated['client_id']);
            if (!$client) {
                return response()->json(['message' => 'العميل غير مملوك لهذا الحساب'], 403);
            }
        }

        $debt = Debt::create([
            'user_id' => Auth::id(),
            ...$validated
        ]);

        // Update client's current_debt if client is provided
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
    }

    public function update(Request $request, $id)
    {
        $debt = Debt::findOrFail($id);
        if ($debt->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'client_id' => 'nullable|exists:clients,id',
            'order_id' => 'nullable|exists:orders,id',
            'amount' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string',
            'status' => 'nullable|in:unpaid,partial,paid',
        ]);

        $oldAmount = $debt->amount;
        $oldClientId = $debt->client_id;

        $debt->update($validated);

        // Update client debts if client changed or amount changed
        if (isset($validated['client_id']) || isset($validated['amount'])) {
            $newClientId = $validated['client_id'] ?? $debt->client_id;
            $newAmount = $validated['amount'] ?? $debt->amount;

            // Adjust old client
            if ($oldClientId) {
                $oldClient = Client::find($oldClientId);
                if ($oldClient) {
                    $oldClient->decrement('current_debt', $oldAmount);
                    $oldClient->decrement('balance_due', $oldAmount);
                }
            }

            // Adjust new client
            if ($newClientId) {
                $newClient = Client::find($newClientId);
                if ($newClient) {
                    $newClient->increment('current_debt', $newAmount);
                    $newClient->increment('balance_due', $newAmount);
                }
            }
        }

        return response()->json($debt->load(['client', 'order']));
    }

    public function destroy($id)
    {
        $debt = Debt::findOrFail($id);
        if ($debt->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        // Subtract from client's debt if applicable
        if ($debt->client_id) {
            $client = Client::find($debt->client_id);
            if ($client) {
                $client->decrement('current_debt', $debt->amount);
                $client->decrement('balance_due', $debt->amount);
            }
        }

        $debt->delete();
        return response()->json(['message' => 'Debt deleted']);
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

        $order = Order::findOrFail($orderId);

        if (!in_array((int) Auth::id(), [
            (int) $order->drug_store_id,
            (int) $order->pharmacy_id,
            (int) $order->cashier_id,
            (int) $order->supplier_id,
        ], true)) {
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
            $client = Client::find($order->client_id);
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
    }
}
