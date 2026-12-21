<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\User;
use App\Models\InventoryBatch;
use App\Models\Client;
use App\Models\Delivery;
use App\Models\OrderEvent;
use App\Models\MarketplaceListing;
use App\Notifications\AppNotification;
use App\Support\AppCache;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;


class OrderController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }
    public function index(Request $request)
    {
        $orders = Order::with(['orderItems.product', 'pharmacy', 'drugStore:id,name,store_name', 'preparer', 'supplier', 'cashier', 'client', 'events.user', 'delivery.driver'])
            ->where(function ($query) {
                $query->where('drug_store_id', Auth::id())
                    ->orWhere('pharmacy_id', Auth::id())
                    ->orWhere('cashier_id', Auth::id())
                    ->orWhere('supplier_id', Auth::id());
            });

        $search = trim($request->input('search', ''));
        if ($search !== '') {
            $orders->where(function ($q) use ($search) {
                $q->where('customer_name', 'like', "%{$search}%")
                    ->orWhere('customer_phone', 'like', "%{$search}%")
                    ->orWhereHas('pharmacy', function ($p) use ($search) {
                        $p->where('name', 'like', "%{$search}%")
                            ->orWhere('store_name', 'like', "%{$search}%");
                    })
                    ->orWhere('id', (int) $search);
            });
        }

        // Backwards-compatible pagination: default keeps returning a plain
        // array; clients that send per_page get a paginated payload.
        $perPage = $request->input('per_page');
        if ($perPage !== null) {
            return response()->json(
                $orders->latest()->paginate(max(1, min((int) $perPage, 500)))
            );
        }

        $orders = $orders->latest()->get();
        return response()->json($orders);
    }

    private function isSupplierAccount(User $user): bool
    {
        return in_array($user->role, ['supplier', 'drug_store'], true);
    }

    /** Seller side = the supplier's owner account, its staff, or an admin. */
    private function isSellerSide(User $user, $sellerId): bool
    {
        if (\App\Services\AdminAuthorization::isFullAdmin($user)) {
            return true;
        }
        $seller = User::find($sellerId);

        return $seller && (int) ($user->parent_id ?: $user->id) === (int) ($seller->parent_id ?: $seller->id);
    }

    public function returnOrder(Request $request, $id)
    {
        $order = Order::findOrFail($id);
        if (!in_array(Auth::id(), [
            $order->drug_store_id,
            $order->pharmacy_id,
            $order->cashier_id,
            $order->supplier_id,
        ], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        if (in_array($order->status, ['completed', 'returned', 'rejected'], true)) {
            return response()->json(['message' => 'Order cannot be returned'], 400);
        }
        
        DB::beginTransaction();
        try {
            // Restore inventory batches. Bonus items were deducted from the
            // supplier's stock at order creation just like paid items (see
            // OrderController::store), so they must be restored too on
            // return - otherwise that stock is lost forever. This mirrors
            // SupplierController::rejectOrder, which already restores both.
            foreach ($order->orderItems as $item) {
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
            
            // Refund money if credit/partial order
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
            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => Auth::id(),
                'event_type' => 'order_returned',
                'note' => $request->input('note', 'Order returned'),
            ]);

            $this->bonusService->releaseForOrder($order->id);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }
        
        return response()->json(['message' => 'Order returned successfully', 'order' => $order->load('orderItems.product', 'client')], 200);
    }

    public function updateOrder(Request $request, $id)
    {
        $order = Order::findOrFail($id);
        
        // Check authorization
        if (!in_array((int) Auth::id(), [
            (int) $order->drug_store_id,
            (int) $order->pharmacy_id,
            (int) $order->cashier_id,
            (int) $order->supplier_id,
        ], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        
        if ($order->status === 'completed' || $order->status === 'returned') {
            return response()->json(['message' => 'Cannot edit completed or returned orders'], 400);
        }
        
        $validated = $request->validate([
            'customer_name' => 'nullable|string|max:255',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'payment_method' => 'nullable|in:cash,credit,partial',
            'amount_paid' => 'nullable|numeric|min:0',
        ]);
        
        $changesMoney = isset($validated['discount_percent']) || isset($validated['amount_paid']) || isset($validated['payment_method']);
        if ($changesMoney && !$this->isSellerSide(Auth::user(), $order->drug_store_id ?: $order->supplier_id)) {
            return response()->json(['message' => 'تعديل الخصم أو الدفع من صلاحية المجهز فقط.'], 403);
        }

        // Recalculate amounts if discount or payment changed
        if (isset($validated['discount_percent']) || isset($validated['amount_paid']) || isset($validated['payment_method'])) {
            $oldDiscount = (float) $order->discount_percent;
            $discountPercent = (float) ($validated['discount_percent'] ?? $oldDiscount);
            $newPrices = [];
            $amountPaid = floatval($validated['amount_paid'] ?? $order->amount_paid);
            $paymentMethod = $validated['payment_method'] ?? $order->payment_method;
            
            // Recalculate total with new discount
            $subtotal = 0;
            foreach ($order->orderItems as $item) {
                // item->price already includes the old discount: undo it first.
                $base = $oldDiscount < 100
                    ? $item->price * 100 / (100 - $oldDiscount)
                    : (float) ($item->product->price ?? 0);
                $itemPrice = $item->is_bonus ? 0 : round($base * (100 - $discountPercent) / 100, 2);
                $newPrices[$item->id] = $itemPrice;
                $subtotal += $itemPrice * $item->quantity;
            }
            
            $dueAmount = max(0, $subtotal - $amountPaid);
            $changeDue = max(0, $amountPaid - $subtotal);
            
            // Validate payment method rules
            if ($paymentMethod === 'cash' && $amountPaid < $subtotal) {
                return response()->json(['message' => 'Cash payment must cover full amount'], 400);
            }
            
            if ($paymentMethod === 'credit' && $amountPaid > 0 && $amountPaid >= $subtotal) {
                return response()->json(['message' => 'Credit orders cannot be fully prepaid'], 400);
            }
            
            // Update client debt if needed
            $oldDue = $order->due_amount;
            if ($order->client_id && $oldDue !== $dueAmount) {
                $client = Client::find($order->client_id);
                if ($client) {
                    $diff = $dueAmount - $oldDue;
                    if ($diff > 0) {
                        $client->increment('current_debt', $diff);
                    } else {
                        $client->decrement('current_debt', abs($diff));
                    }
                }
            }
            
            foreach ($order->orderItems as $item) {
                $item->update(['price' => $newPrices[$item->id]]);
            }

            $order->update(array_merge(
                $validated,
                [
                    'total_amount' => $subtotal,
                    'amount_paid' => $amountPaid,
                    'due_amount' => $dueAmount,
                    'change_due' => $changeDue,
                    'payment_method' => $paymentMethod,
                ]
            ));
        } else {
            $order->update($validated);
        }
        
        return response()->json($order->load(['orderItems.product', 'client']), 200);
    }

    public function store(Request $request)
    {
        $request->validate([
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.listing_id' => 'nullable|exists:marketplace_listings,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.price' => 'nullable|numeric|min:0',
            'items.*.warehouse_id' => 'nullable|exists:warehouses,id',
            'client_id' => 'nullable|exists:clients,id',
            'customer_name' => 'nullable|string|max:255',
            'customer_phone' => 'nullable|string|max:50',
            'customer_location' => 'nullable|string|max:255',
            'preparer_id' => 'nullable|exists:preparers,id',
            'supplier_id' => 'nullable|exists:users,id',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'payment_method' => 'nullable|in:cash,credit,partial',
            'amount_paid' => 'nullable|numeric|min:0',
        ]);

        $supplierId = $request->filled('supplier_id')
            ? $request->input('supplier_id')
            : ($request->filled('drug_store_id') ? $request->input('drug_store_id') : null);

        if (!$supplierId) {
            $supplierId = $request->input('selected_supplier_id') ?: $request->input('supplier') ?: null;
        }

        if (!$supplierId) {
            return response()->json(['message' => 'يجب اختيار المجهز قبل إنشاء الطلبية.'], 422);
        }

        $paymentMethod = $request->input('payment_method', 'cash');
        $amountPaid = $request->has('amount_paid') ? floatval($request->input('amount_paid')) : null;

        if (in_array($paymentMethod, ['credit', 'partial'], true) && !$request->client_id) {
            return response()->json(['message' => 'يجب اختيار عميل عند الدفع بالآجل أو الجزئي.'], 422);
        }

        if ($amountPaid !== null && $amountPaid < 0) {
            return response()->json(['message' => 'المبلغ المدفوع غير صالح.'], 422);
        }

        if ($paymentMethod === 'partial' && $amountPaid === null) {
            return response()->json(['message' => 'الدفع الجزئي يتطلب مبلغًا مدفوعًا أكبر من صفر.'], 422);
        }

        if ($paymentMethod === 'credit' && $amountPaid !== null && $amountPaid >= 999999999) {
            return response()->json(['message' => 'المبلغ المدفوع غير صالح.'], 422);
        }

        if ($supplierId) {
            $selectedSupplier = User::find($supplierId);
            if (!$selectedSupplier || !$this->isSupplierAccount($selectedSupplier)) {
                return response()->json(['message' => 'المستخدم المحدد ليس مجهزاً.'], 422);
            }
        }

        // Money fields are only trusted from the seller side.
        $sellerId = $request->input('drug_store_id') ?: $supplierId;
        $isSeller = $this->isSellerSide(Auth::user(), $sellerId);

        if (!$isSeller && ($request->client_id || $paymentMethod !== 'cash' || (float) $request->input('discount_percent', 0) > 0)) {
            return response()->json(['message' => 'الخصم والآجل وحساب العميل من صلاحية المجهز فقط.'], 403);
        }

        if ($request->client_id) {
            $client = Client::findOrFail($request->client_id);
            if (!$this->isSellerSide(User::findOrFail($client->user_id), $sellerId)) {
                return response()->json(['message' => 'العميل المحدد لا يتبع هذا المجهز.'], 403);
            }
        }

        DB::beginTransaction();

        try {
            $totalAmount = 0;
            $drugStoreId = $request->filled('drug_store_id') ? $request->input('drug_store_id') : null;
            if (!$drugStoreId && $supplierId) {
                $drugStoreId = $supplierId;
            }
            $orderItems = [];
            $bonusItems = [];
            $bonusRedemptions = [];

            $orderDiscount = floatval($request->input('discount_percent', 0));

            foreach ($request->items as $item) {
                $product = Product::lockForUpdate()->findOrFail($item['product_id']);
                $listing = null;
                $listingId = $item['listing_id'] ?? null;

                if ($listingId) {
                    $listing = MarketplaceListing::findOrFail($listingId);

                    if ($listing->product_id !== $item['product_id']) {
                        throw new \Exception("The selected listing does not match product: {$product->name}");
                    }

                    if ($drugStoreId === null) {
                        $drugStoreId = $listing->makhkhir_id;
                    } elseif ($drugStoreId !== $listing->makhkhir_id) {
                        throw new \Exception('جميع عناصر الطلب يجب أن تكون من نفس المذخر.');
                    }

                    if ($listing->quantity_for_sale < $item['quantity']) {
                        throw new \Exception("Not enough quantity_for_sale in listing for product: {$product->name}");
                    }
                }

                if ($drugStoreId === null) {
                    $drugStoreId = $product->user_id;
                }

                if ((int) $product->user_id !== (int) $drugStoreId) {
                    throw new \Exception('المنتج المحدد («' . $product->name . '») لا يتبع المجهز المختار.');
                }

                if (!$isSeller && !$listing) {
                    throw new \Exception('المنتج «' . $product->name . '» غير معروض في السوق.');
                }

                $remainingQty = $item['quantity'];
                $itemWarehouseId = $item['warehouse_id'] ?? null;
                if ($itemWarehouseId) {
                    $wh = \App\Models\Warehouse::where('id', $itemWarehouseId)
                        ->where('user_id', $drugStoreId ?? $product->user_id)
                        ->first();
                    if (!$wh) {
                        throw new \Exception("Invalid warehouse for product: {$product->name}");
                    }
                }
                $batches = InventoryBatch::where('product_id', $product->id)
                    ->where('quantity', '>', 0)
                    ->when($itemWarehouseId, fn ($q) => $q->where('warehouse_id', $itemWarehouseId))
                    ->orderBy('expiry_date', 'asc')
                    ->lockForUpdate()
                    ->get();

                $totalAvailable = $batches->sum('quantity');
                if ($totalAvailable < $item['quantity']) {
                    throw new \Exception("Insufficient stock for product: {$product->name}");
                }

                $dbPrice = $listing
                    ? (float) $listing->marketplace_price * (100 - (float) ($listing->discount_percent ?? 0)) / 100
                    : (float) $product->price;
                $itemPrice = ($isSeller && isset($item['price'])) ? floatval($item['price']) : $dbPrice;

                if ($orderDiscount > 0) {
                    $itemPrice = $itemPrice * (100 - $orderDiscount) / 100;
                }

                $totalAmount += $itemPrice * $item['quantity'];

                foreach ($batches as $batch) {
                    if ($remainingQty <= 0) break;

                    $deductQty = min($remainingQty, $batch->quantity);
                    $batch->decrement('quantity', $deductQty);
                    $remainingQty -= $deductQty;
                }

                $totalQuantity = InventoryBatch::where('product_id', $product->id)->sum('quantity');
                $product->update(['quantity' => $totalQuantity]);

                $orderItems[] = [
                    'listing_id' => $listingId,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price' => $itemPrice,
                    'is_bonus' => false
                ];

                $bonusResult = $this->bonusService->reserveOrderBonus(
                    $product,
                    $item['quantity'],
                    $product->user_id,
                    $itemWarehouseId
                );

                if ($bonusResult['ok'] && $bonusResult['bonus_count'] > 0) {
                    $bonusItems[] = [
                        'product_id' => $item['product_id'],
                        'quantity' => $bonusResult['bonus_count'],
                        'price' => 0,
                        'is_bonus' => true,
                    ];
                    $bonusRedemptions[] = [
                        'user_id' => $product->user_id,
                        'product_id' => $item['product_id'],
                        'bonus_offer_id' => $bonusResult['rule']['offer_id'] ?? null,
                        'purchased_quantity' => $item['quantity'],
                        'bonus_quantity' => $bonusResult['bonus_count'],
                        'source' => 'order',
                        'rule' => $bonusResult['rule'],
                    ];

                    // Re-sync the denormalised product quantity after bonus units
                    // were deducted from the batches, so product.quantity matches
                    // the true batch total (purchased + bonus) rather than only the
                    // purchased deduction.
                    $this->bonusService->syncProductQuantity($product);
                }
            }

            $totalAmount = round($totalAmount, 2);

            // A buyer cannot declare how much was paid.
            if (!$isSeller) {
                if ($amountPaid !== null && $amountPaid < $totalAmount - 0.01) {
                    throw new \Exception('تغير سعر أحد المنتجات، حدّث الصفحة وأعد الطلب.');
                }
                $amountPaid = $totalAmount;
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
                throw new \Exception('المبلغ المدفوع أكبر من الإجمالي غير مسموح به عند الدفع بالآجل.');
            }

            if ($request->client_id && $dueAmount > 0) {
                $client = Client::lockForUpdate()->findOrFail($request->client_id);

                // Get total pending orders
                $pendingOrdersTotal = Order::where('client_id', $client->id)
                    ->where('status', 'pending')
                    ->sum('total_amount');

                $newDebt = $client->current_debt + $pendingOrdersTotal + $dueAmount;
                $creditLimit = $client->credit_limit;

                if ($client->tier === 'VIP') {
                    $creditLimit = $creditLimit * 2;
                }

                if ($newDebt > $creditLimit) {
                    throw new \Exception("Credit limit exceeded. Your credit limit is {$creditLimit}");
                }

                $client->increment('current_debt', $dueAmount);
            }

            $order = Order::create([
                'pharmacy_id' => Auth::id(),
                'drug_store_id' => $drugStoreId,
                'client_id' => $request->client_id,
                'customer_name' => $request->customer_name,
                'customer_phone' => $request->customer_phone,
                'customer_location' => $request->customer_location,
                'customer_coords' => $request->input('customer_coords'),
                'total_amount' => $totalAmount,
                'discount_percent' => floatval($request->input('discount_percent', 0)),
                'status' => 'pending',
                'preparer_id' => $request->preparer_id,
                'supplier_id' => $supplierId,
                'cashier_id' => Auth::user()->role === 'cashier' ? Auth::id() : null,
                'payment_method' => $paymentMethod,
                'amount_paid' => $amountPaid,
                'due_amount' => $dueAmount,
                'change_due' => $changeDue,
                'delivery_method' => $request->input('delivery_method', 'pickup'),
            ]);

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => Auth::id(),
                'event_type' => Auth::user()->role === 'cashier' ? 'cashier_created_order' : 'order_created',
                'note' => 'تم إنشاء الطلب وإرساله إلى المجهز المختار.',
                'meta' => [
                    'supplier_id' => $supplierId,
                    'drug_store_id' => $drugStoreId,
                    'request_supplier_id' => $request->input('supplier_id'),
                    'request_drug_store_id' => $request->input('drug_store_id'),
                ],
            ]);

            foreach ($orderItems as $item) {
                if (!empty($item['listing_id'])) {
                    MarketplaceListing::where('id', $item['listing_id'])->decrement('quantity_for_sale', $item['quantity']);
                    AppCache::bump('marketplace');
                }

                OrderItem::create([
                    'order_id' => $order->id,
                    'listing_id' => $item['listing_id'] ?? null,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price' => $item['price'],
                    'is_bonus' => $item['is_bonus'] ?? false
                ]);
            }

            foreach ($bonusItems as $index => $item) {
                $bonusOrderItem = OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price' => $item['price'],
                    'is_bonus' => $item['is_bonus']
                ]);

                $redemption = $bonusRedemptions[$index] ?? null;
                if ($redemption) {
                    $this->bonusService->record([
                        'user_id' => $redemption['user_id'],
                        'order_id' => $order->id,
                        'order_item_id' => $bonusOrderItem->id,
                        'product_id' => $redemption['product_id'],
                        'bonus_offer_id' => $redemption['bonus_offer_id'],
                        'purchased_quantity' => $redemption['purchased_quantity'],
                        'bonus_quantity' => $redemption['bonus_quantity'],
                        'status' => 'reserved',
                        'source' => $redemption['source'],
                    ]);
                }
            }

            Delivery::create([
                'order_id' => $order->id,
                'status' => 'pending',
            ]);

            $drugStoreUser = $drugStoreId ? User::find($drugStoreId) : null;
            if ($drugStoreUser) {
                $pharmacyUser = Auth::user();
                $drugStoreUser->notify(new AppNotification(
                    'order_created',
                    'طلب جديد',
                    'لديك طلب جديد من ' . ($pharmacyUser->name ?? 'عميل') . ' بقيمة ' . number_format($totalAmount, 0) . ' د.ع',
                    '/supplier/orders'
                ));
            }

            DB::commit();

            return response()->json($order->load(['orderItems.product', 'supplier', 'cashier', 'client', 'events.user']), 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }
    }
}
