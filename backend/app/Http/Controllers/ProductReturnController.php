<?php

namespace App\Http\Controllers;

use App\Models\ProductReturn;
use App\Models\Order;
use App\Models\InventoryBatch;
use App\Models\Client;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class ProductReturnController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }
    public function index()
    {
        $returns = ProductReturn::with(['order.orderItems.product', 'order.client', 'order.cashier', 'order.supplier'])
            ->whereHas('order', function ($query) {
                $query->where('drug_store_id', Auth::id());
            })
            ->latest()->get();
        return response()->json($returns);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'order_id' => 'required|exists:orders,id',
            'reason' => 'required|string',
            'status' => 'nullable|in:pending,approved,rejected',
        ]);

        $order = Order::findOrFail($validated['order_id']);
        if ($order->drug_store_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $return = ProductReturn::create([
            ...$validated,
            'status' => $validated['status'] ?? 'pending'
        ]);
        return response()->json($return, 201);
    }

    public function update(Request $request, $id)
    {
        $return = ProductReturn::findOrFail($id);

        if ($return->order->drug_store_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'reason' => 'nullable|string',
            'status' => 'nullable|in:pending,approved,rejected',
        ]);

        $isApproving = $validated['status'] === 'approved' && $return->status !== 'approved';

        if ($isApproving) {
            DB::beginTransaction();
            try {
                $order = $return->order;
                
                foreach ($order->orderItems as $item) {
                    if (!$item->is_bonus) {
                        $batch = InventoryBatch::where('product_id', $item->product_id)
                            ->orderBy('expiry_date', 'desc')
                            ->first();

                        if ($batch) {
                            $batch->increment('quantity', $item->quantity);
                        } else {
                            $product = $item->product;
                            InventoryBatch::create([
                                'product_id' => $item->product_id,
                                'batch_number' => 'RESTORE-' . $item->product_id . '-' . time(),
                                'barcode' => $product?->barcode ?? 'RESTORE-' . $item->product_id,
                                'quantity' => $item->quantity,
                                'expiry_date' => $product?->expiry_date ?? now()->addYear()->toDateString(),
                            ]);
                        }

                        $product = $item->product;
                        if ($product) {
                            $totalQty = InventoryBatch::where('product_id', $product->id)->sum('quantity');
                            $product->update(['quantity' => $totalQty]);
                        }
                    }
                }
                
                if (in_array($order->payment_method, ['credit', 'partial']) && $order->client_id && $order->due_amount > 0) {
                    $client = Client::find($order->client_id);
                    if ($client) {
                        $client->decrement('current_debt', $order->due_amount);
                    }
                }
                
                $order->update([
                    'status' => 'returned',
                    'amount_paid' => 0,
                    'due_amount' => 0,
                    'change_due' => 0,
                ]);

                $this->bonusService->releaseForOrder($order->id);

                DB::commit();
            } catch (\Exception $e) {
                DB::rollBack();
                return response()->json(['message' => $e->getMessage()], 400);
            }
        }

        if ($isApproving) {
            $return->update(['status' => 'approved']);
        } else {
            $return->update($validated);
        }
        return response()->json($return->load('order'));
    }

    public function destroy(int $id)
    {
        $return = ProductReturn::findOrFail($id);

        if ($return->order->drug_store_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $return->delete();
        return response()->json(['message' => 'Return deleted']);
    }
}
