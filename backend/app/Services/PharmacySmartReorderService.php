<?php

namespace App\Services;

use App\Models\PharmacyInventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderEvent;
use App\Models\Delivery;
use App\Models\MarketplaceListing;
use Illuminate\Support\Facades\DB;

class PharmacySmartReorderService
{
    public function checkAndSuggest(int $pharmacyId): array
    {
        $lowItems = PharmacyInventory::with('product')
            ->where('pharmacy_id', $pharmacyId)
            ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
            ->where('stock_quantity', '>', 0)
            ->get();

        if ($lowItems->isEmpty()) {
            return ['suggestions' => [], 'message' => 'جميع المنتجات متوفرة بكميات كافية.'];
        }

        $suggestions = [];
        foreach ($lowItems as $item) {
            $listing = MarketplaceListing::where('product_id', $item->product_id)
                ->where('quantity_for_sale', '>', 0)
                ->orderBy('marketplace_price', 'asc')
                ->first();

            $suggestions[] = [
                'product_id' => $item->product_id,
                'product_name' => $item->product?->name ?? 'منتج',
                'current_stock' => $item->stock_quantity,
                'threshold' => $item->minimum_stock_threshold,
                'suggested_quantity' => max($item->minimum_stock_threshold * 2 - $item->stock_quantity, $item->minimum_stock_threshold),
                'available_in_marketplace' => $listing ? [
                    'listing_id' => $listing->id,
                    'price' => $listing->marketplace_price,
                    'available_qty' => $listing->quantity_for_sale,
                    'vendor_id' => $listing->makhkhir_id,
                ] : null,
            ];
        }

        return ['suggestions' => $suggestions, 'message' => count($suggestions) . ' منتجات بحاجة لإعادة طلب.'];
    }

    public function createDraftOrder(int $pharmacyId, array $items): array
    {
        try {
            DB::beginTransaction();

            $totalAmount = 0;
            $orderItems = [];
            $drugStoreId = null;

            foreach ($items as $item) {
                $listing = MarketplaceListing::with('product')->findOrFail($item['listing_id']);

                if ($listing->quantity_for_sale < $item['quantity']) {
                    throw new \Exception("الكمية غير متوفرة للإعلان: {$listing->product?->name}");
                }

                if ($drugStoreId === null) {
                    $drugStoreId = $listing->makhkhir_id;
                } elseif ($drugStoreId !== $listing->makhkhir_id) {
                    throw new \Exception('جميع العناصر يجب أن تكون من نفس المذخر.');
                }

                $price = $listing->marketplace_price;
                $totalAmount += $price * $item['quantity'];

                $orderItems[] = [
                    'listing_id' => $listing->id,
                    'product_id' => $listing->product_id,
                    'quantity' => $item['quantity'],
                    'price' => $price,
                ];
            }

            $order = Order::create([
                'pharmacy_id' => $pharmacyId,
                'drug_store_id' => $drugStoreId,
                'supplier_id' => $drugStoreId,
                'total_amount' => $totalAmount,
                'status' => 'pending',
                'payment_method' => 'cash',
                'amount_paid' => 0,
                'due_amount' => $totalAmount,
                'delivery_method' => 'pickup',
            ]);

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => $pharmacyId,
                'event_type' => 'auto_reorder',
                'note' => 'إعادة طلب تلقائي بسبب انخفاض المخزون.',
            ]);

            Delivery::firstOrCreate(
                ['order_id' => $order->id],
                ['status' => 'pending']
            );

            foreach ($orderItems as $item) {
                MarketplaceListing::where('id', $item['listing_id'])->decrement('quantity_for_sale', $item['quantity']);

                OrderItem::create([
                    'order_id' => $order->id,
                    'listing_id' => $item['listing_id'],
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price' => $item['price'],
                ]);
            }

            DB::commit();

            return [
                'success' => true,
                'order' => $order->load(['orderItems.product', 'drugStore']),
                'message' => 'تم إنشاء طلبية إعادة تموين.',
            ];
        } catch (\Exception $e) {
            DB::rollBack();
            return ['success' => false, 'message' => $e->getMessage()];
        }
    }
}
