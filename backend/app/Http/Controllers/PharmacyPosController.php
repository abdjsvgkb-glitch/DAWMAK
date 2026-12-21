<?php

namespace App\Http\Controllers;

use App\Models\PharmacyInventory;
use App\Models\Client;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderEvent;
use App\Models\Delivery;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class PharmacyPosController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }
    public function search(Request $request)
    {
        $user = Auth::user();
        $search = $request->q;

        $items = PharmacyInventory::with('product')
            ->where('pharmacy_id', $user->id)
            ->where('stock_quantity', '>', 0)
            ->where(function ($q) use ($search) {
                $q->whereHas('product', function ($p) use ($search) {
                    $p->where('name', 'like', "%{$search}%")
                      ->orWhere('scientific_name', 'like', "%{$search}%")
                      ->orWhere('barcode', 'like', "%{$search}%");
                })
                ->orWhere('batch_number', 'like', "%{$search}%");
            })
            ->orderBy('expiry_date', 'asc')
            ->limit(30)
            ->get();

        $items->each(fn($item) => $item->setAttribute('bonus', $this->bonusFor($item->product)));

        $this->attachUnits($items);

        return response()->json($items);
    }

    /**
     * Resolve the active "buy X get Y" bonus rule for a product (offer first,
     * else the legacy per-product fields), so the POS UI can show eligibility.
     * Returns null when no rule applies.
     */
    protected function bonusFor(?\App\Models\Product $product): ?array
    {
        if (!$product) {
            return null;
        }
        $rule = $this->bonusService->resolveRule($product, Auth::id());
        return $rule ? ['buy' => $rule['buy'], 'get' => $rule['get']] : null;
    }

    public function searchByBarcode($barcode)
    {
        $user = Auth::user();

        // GS1 DataMatrix: "01" + 14-digit GTIN, then expiry/lot/serial.
        $codes = [$barcode];
        if (preg_match('/^(?:\]d2)?\x1d?01(\d{14})/', $barcode, $m)) {
            array_push($codes, $m[1], substr($m[1], 1), ltrim($m[1], '0'));
        }

        $item = PharmacyInventory::with('product')
            ->where('pharmacy_id', $user->id)
            ->where('stock_quantity', '>', 0)
            ->where(fn ($q) => $q->whereNull('expiry_date')->orWhereDate('expiry_date', '>=', now()->toDateString()))
            ->whereHas('product', function ($q) use ($codes) {
                $q->whereIn('barcode', $codes);
            })
            ->orderBy('expiry_date', 'asc')
            ->first();

        if (!$item) {
            return response()->json(['message' => 'المنتج غير موجود في المخزون.'], 404);
        }

        $item->setAttribute('bonus', $this->bonusFor($item->product));

        $this->attachUnits(collect([$item]));

        return response()->json($item);
    }

    public function getInventory()
    {
        $user = Auth::user();

        $limit = min((int) request('limit', 50), 5000);

        $items = PharmacyInventory::with('product')
            ->where('pharmacy_id', $user->id)
            ->where('stock_quantity', '>', 0)
            ->orderBy('expiry_date', 'asc')
            ->limit($limit)
            ->get();

        $grouped = $items->groupBy('product_id')->map(function ($batches) {
            $first = $batches->first();
            return [
                'product_id' => $first->product_id,
                'product' => $first->product,
                'bonus' => $this->bonusFor($first->product),
                'total_quantity' => $batches->sum('stock_quantity'),
                'units' => $first->product?->units ?? [],
                'batches' => $batches->map(fn($b) => [
                    'id' => $b->id,
                    'batch_number' => $b->batch_number,
                    'expiry_date' => $b->expiry_date?->format('Y-m-d'),
                    'stock_quantity' => $b->stock_quantity,
                    'retail_price' => $b->retail_price,
                    'cost_price' => $b->cost_price,
                    'discount_percent' => $b->discount_percent,
                    'minimum_stock_threshold' => $b->minimum_stock_threshold,
                ]),
            ];
        })->values();

        return response()->json($grouped);
    }

    public function checkout(Request $request)
    {
        $request->validate([
            'items' => 'required|array|min:1',
            'items.*.pharmacy_inventory_id' => 'required|exists:pharmacy_inventories,id',
            'items.*.quantity' => 'required|integer|min:1',
            'client_id' => 'nullable|exists:clients,id',
            'customer_name' => 'nullable|string|max:255',
            'customer_phone' => 'nullable|string|max:50',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'payment_method' => 'nullable|in:cash,credit,partial',
            'amount_paid' => 'nullable|numeric|min:0',
        ]);

        $user = Auth::user();
        $paymentMethod = $request->input('payment_method', 'cash');
        $amountPaid = $request->has('amount_paid') ? floatval($request->input('amount_paid')) : null;

        $ref = $request->input('client_ref') ? $user->id . ':' . substr((string) $request->input('client_ref'), 0, 60) : null;
        if ($ref && ($done = \App\Models\Order::where('client_ref', $ref)->first())) {
            return response()->json(['order' => $done->load('orderItems.product'), 'low_stock_alerts' => []], 200);
        }

        DB::beginTransaction();
        try {
            $totalAmount = 0;
            $orderItems = [];
            $posBonusRedemptions = [];

            foreach ($request->items as $item) {
                $inv = PharmacyInventory::lockForUpdate()
                    ->where('id', $item['pharmacy_inventory_id'])
                    ->where('pharmacy_id', $user->id)
                    ->firstOrFail();

                if ($inv->expiry_date && $inv->expiry_date->toDateString() < now()->toDateString()) {
                    throw new \Exception("{$inv->product->name}: هذه الوجبة منتهية الصلاحية ولا يمكن بيعها.");
                }

                if ($inv->stock_quantity < $item['quantity']) {
                    throw new \Exception("الكمية المطلوبة من {$inv->product->name} غير متوفرة.");
                }

                $retailPrice = floatval($inv->retail_price ?? 0);
                $costPrice = floatval($inv->cost_price ?? 0);
                $price = $retailPrice > 0 ? $retailPrice : ($costPrice > 0 ? $costPrice * 1.1 : 0);
                $itemTotal = $price * $item['quantity'];
                $totalAmount += $itemTotal;

                $inv->decrement('stock_quantity', $item['quantity']);

                $orderItems[] = [
                    'inventory_id' => $inv->id,
                    'product_id' => $inv->product_id,
                    'quantity' => $item['quantity'],
                    'price' => $price,
                    'is_bonus' => false,
                ];

                $product = $inv->product;
                if ($product) {
                    $bonusResult = $this->bonusService->reservePharmacyPosBonus(
                        $product,
                        $item['quantity'],
                        [$inv->id],
                        $user->id
                    );

                    if ($bonusResult['ok'] && !empty($bonusResult['items'])) {
                        foreach ($bonusResult['items'] as $bonusLine) {
                            $orderItems[] = [
                                'inventory_id' => $bonusLine['inventory_id'],
                                'product_id' => $bonusLine['product_id'],
                                'quantity' => $bonusLine['quantity'],
                                'price' => 0,
                                'is_bonus' => true,
                            ];
                        }
                        $posBonusRedemptions[] = [
                            'user_id' => $user->id,
                            'product_id' => $product->id,
                            'bonus_offer_id' => $bonusResult['rule']['offer_id'] ?? null,
                            'purchased_quantity' => $item['quantity'],
                            'bonus_quantity' => $bonusResult['bonus_count'],
                            'source' => 'pharmacy_pos',
                        ];
                    }
                }
            }

            $orderDiscount = floatval($request->input('discount_percent', 0));
            if ($orderDiscount > 0) {
                $totalAmount = $totalAmount * (100 - $orderDiscount) / 100;
            }

            if ($amountPaid === null) {
                $amountPaid = $paymentMethod === 'cash' ? $totalAmount : 0;
            }

            $dueAmount = max(0, $totalAmount - $amountPaid);
            $changeDue = max(0, $amountPaid - $totalAmount);

            if ($paymentMethod === 'cash' && $amountPaid < $totalAmount) {
                throw new \Exception('الدفع النقدي يجب أن يغطي إجمالي الفاتورة بالكامل.');
            }

            if ($paymentMethod === 'partial' && ($amountPaid <= 0 || $amountPaid >= $totalAmount)) {
                throw new \Exception('الدفع الجزئي يتطلب مبلغًا مدفوعًا أكبر من صفر وأقل من الإجمالي.');
            }

            if ($paymentMethod === 'credit' && $amountPaid > $totalAmount) {
                throw new \Exception('المبلغ المدفوع أكبر من الإجمالي غير مسموح به مع الآجل.');
            }

            // Validate client ownership (tenant isolation) and handle client debt
            $client = null;
            if ($request->client_id) {
                $client = Client::lockForUpdate()
                    ->where('user_id', $user->id)
                    ->findOrFail($request->client_id);

                if ($dueAmount > 0) {
                    $pendingOrdersTotal = Order::where('client_id', $client->id)
                        ->where('status', 'pending')
                        ->sum('total_amount');

                    $newDebt = $client->current_debt + $pendingOrdersTotal + $dueAmount;
                    $creditLimit = $client->credit_limit;
                    if ($client->tier === 'VIP') $creditLimit *= 2;

                    if ($newDebt > $creditLimit) {
                        throw new \Exception("تم تجاوز الحد الائتماني. الحد: {$creditLimit}");
                    }

                    $client->increment('current_debt', $dueAmount);
                }
            }

            $order = Order::create([
                'pharmacy_id' => $user->id,
                'drug_store_id' => $user->id,
                'client_id' => $request->client_id,
                'customer_name' => $request->customer_name,
                'customer_phone' => $request->customer_phone,
                'total_amount' => $totalAmount,
                'discount_percent' => $orderDiscount,
                'status' => 'completed',
                'cashier_id' => $user->id,
                'payment_method' => $paymentMethod,
                'amount_paid' => $amountPaid,
                'due_amount' => $dueAmount,
                'change_due' => $changeDue,
                'delivery_method' => 'pickup',
            ]);

            // unique index: a concurrent duplicate rolls the whole sale back
            if ($ref) {
                $order->forceFill(['client_ref' => $ref])->save();
            }

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => $user->id,
                'event_type' => 'pos_sale',
                'note' => 'بيع نقدي من صيدلية.',
            ]);

            foreach ($orderItems as $item) {
                if (!empty($item['is_bonus'])) {
                    OrderItem::create([
                        'order_id' => $order->id,
                        'product_id' => $item['product_id'],
                        'quantity' => $item['quantity'],
                        'price' => 0,
                        'is_bonus' => true,
                    ]);
                    continue;
                }

                OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price' => $item['price'],
                ]);
            }

            foreach ($posBonusRedemptions as $redemption) {
                $this->bonusService->record([
                    'user_id' => $redemption['user_id'],
                    'order_id' => $order->id,
                    'product_id' => $redemption['product_id'],
                    'bonus_offer_id' => $redemption['bonus_offer_id'],
                    'purchased_quantity' => $redemption['purchased_quantity'],
                    'bonus_quantity' => $redemption['bonus_quantity'],
                    'status' => 'reserved',
                    'source' => $redemption['source'],
                ]);
            }

            // Smart reorder check
            $lowStockItems = PharmacyInventory::where('pharmacy_id', $user->id)
                ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
                ->where('stock_quantity', '>', 0)
                ->with('product')
                ->get();

            foreach ($lowStockItems as $lowItem) {
                $user->notify(new \App\Notifications\AppNotification(
                    'low_stock',
                    'مخزون منخفض',
                    'المنتج ' . ($lowItem->product?->name ?? '') . ' وصل إلى ' . $lowItem->stock_quantity . ' قطعة (الحد الأدنى: ' . $lowItem->minimum_stock_threshold . ')',
                    '/pharmacy/inventory'
                ));
            }

            DB::commit();

            return response()->json([
                'order' => $order->load(['orderItems.product', 'client']),
                'low_stock_alerts' => $lowStockItems->map(fn($item) => [
                    'product_name' => $item->product?->name ?? 'منتج',
                    'current_stock' => $item->stock_quantity,
                    'threshold' => $item->minimum_stock_threshold,
                ]),
            ], 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }
    }

    public function updateThreshold(Request $request, $id)
    {
        $request->validate(['threshold' => 'required|integer|min:0']);

        $item = PharmacyInventory::where('pharmacy_id', Auth::id())->findOrFail($id);
        $item->update(['minimum_stock_threshold' => $request->threshold]);

        return response()->json($item->load('product'));
    }

    public function updatePrice(Request $request, $id)
    {
        $request->validate(['price' => 'required|numeric|min:0']);

        $item = PharmacyInventory::where('pharmacy_id', Auth::id())->findOrFail($id);
        $item->update(['retail_price' => $request->price]);

        return response()->json($item->load('product'));
    }

    protected function attachUnits($items): void
    {
        $items->each(function ($item) {
            if ($item->product) {
                $item->product->load('units');
                $item->setAttribute('units', $item->product->units);
            } else {
                $item->setAttribute('units', []);
            }
        });
    }
}
