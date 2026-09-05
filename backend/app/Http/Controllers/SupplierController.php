<?php

namespace App\Http\Controllers;

use App\Models\InventoryBatch;
use App\Models\MarketplaceListing;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderEvent;
use App\Models\PharmacyInventory;
use App\Models\Product;
use App\Models\User;
use App\Notifications\AppNotification;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class SupplierController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }
    private function isSupplierActor(User $user): bool
    {
        return in_array($user->role, ['supplier', 'drug_store'], true);
    }

    private function authorizeSupplierActor(): ?User
    {
        $user = Auth::user();
        if (!$user || !$this->isSupplierActor($user)) {
            return null;
        }

        return $user;
    }

    private function isWarehouseManager(User $user): bool
    {
        return $user->role === 'drug_store';
    }

    private function ordersForCurrentActor()
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return null;
        }

        // A supplier can be a staff account under a drug store.  Marketplace
        // orders are addressed to that store, so include the parent store ID.
        $accessibleIds = [$user->id];
        if ($user->role === 'supplier' && $user->parent_id) {
            $accessibleIds[] = $user->parent_id;
        }

        $query = Order::query();

        if ($this->isWarehouseManager($user)) {
            return $query->whereIn('drug_store_id', $accessibleIds);
        }

        return $query->where(function ($query) use ($accessibleIds, $user) {
            $query->where('supplier_id', $user->id)
                ->orWhere(function ($subQuery) use ($accessibleIds) {
                    $subQuery->whereNull('supplier_id')
                        ->whereIn('drug_store_id', $accessibleIds);
                });
        })->whereIn('status', $this->supplierVisibleStatuses($user));
    }

    private function supplierVisibleStatuses(User $user): array
    {
        $statuses = ['pending', 'approved', 'accepted', 'preparing', 'completed', 'returned', 'rejected'];

        if (!$this->isWarehouseManager($user)) {
            $statuses = array_values(array_diff($statuses, ['pending']));
        }

        return $statuses;
    }

    private function findAccessibleOrder(int $id): ?Order
    {
        $query = $this->ordersForCurrentActor();
        if (!$query) {
            return null;
        }

        return $query->find($id);
    }

    public function getOrders()
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $orders = $this->ordersForCurrentActor()
            ->with(['orderItems.product', 'pharmacy', 'cashier', 'supplier', 'events.user'])
            ->latest()
            ->get();

        return response()->json($orders);
    }

    public function stats()
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = $this->ordersForCurrentActor();
        $activeStatuses = ['pending', 'approved', 'accepted', 'preparing'];
        if (!$this->isWarehouseManager($user)) {
            $activeStatuses = array_values(array_diff($activeStatuses, ['pending']));
        }

        return response()->json([
            'active_count' => $query->clone()->whereIn('status', $activeStatuses)->count(),
            'completed_count' => $query->clone()->where('status', 'completed')->count(),
            'has_active_order' => $query->clone()->whereIn('status', $activeStatuses)->exists(),
        ]);
    }

    public function teamSuppliers()
    {
        $user = $this->authorizeSupplierActor();
        if (!$user || !$this->isWarehouseManager($user)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $suppliers = User::where('parent_id', $user->id)
            ->where('role', 'supplier')
            ->orderBy('name')
            ->get(['id', 'name', 'store_name', 'email']);

        return response()->json($suppliers);
    }

    public function approveOrder(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user || !$this->isWarehouseManager($user)) {
            return response()->json(['message' => 'Unauthorized — فقط المذخر يمكنه اعتماد الطلبات وتحديد المجهز.'], 403);
        }

        $request->validate([
            'supplier_id' => 'required|exists:users,id',
        ]);

        $order = Order::where('id', $id)->where('drug_store_id', $user->id)->first();
        if (!$order) {
            return response()->json(['message' => 'الطلب ليس تابعاً لمذخرك.'], 403);
        }
        if ($order->status !== 'pending') {
            return response()->json(['message' => 'لا يمكن اعتماد الطلب في هذه الحالة.'], 400);
        }

        $supplier = User::where('id', $request->input('supplier_id'))
            ->where('role', 'supplier')
            ->where('parent_id', $user->id)
            ->first();
        if (!$supplier) {
            return response()->json(['message' => 'المجهز المختار ليس من فريق مذخرك.'], 422);
        }

        $order->update([
            'status' => 'approved',
            'supplier_id' => $supplier->id,
        ]);

        OrderEvent::create([
            'order_id' => $order->id,
            'user_id' => $user->id,
            'event_type' => 'drug_store_approved_order',
            'note' => 'اعتمد المذخر الطلب وحدد المجهز: ' . $supplier->name . '.',
        ]);

        if ($order->pharmacy_id) {
            User::find($order->pharmacy_id)?->notify(new AppNotification(
                'order_approved',
                'تم اعتماد طلبك',
                'اعتمد المذخر طلبك رقم #' . $order->id . ' وحدد المجهز لتنفيذه.',
                '/orders'
            ));
        }

        $supplier->notify(new AppNotification(
            'order_assigned',
            'طلبية جديدة لك',
            'كلفك المذخر بتنفيذ الطلبية رقم #' . $order->id . ' — انتظر في صفحة طلبات التجهيز.',
            '/supplier/orders'
        ));

        return response()->json($order->fresh()->load(['orderItems.product', 'events.user']));
    }

    public function acceptOrder(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validator = Validator::make($request->all(), [
            'assigned_supplier_id' => 'nullable|exists:users,id',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => $validator->errors()->first('assigned_supplier_id') ?: 'يرجى اختيار المجهز قبل قبول الطلبية.'], 422);
        }

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        if ($this->isWarehouseManager($user) && !$order->supplier_id) {
            return response()->json(['message' => 'يرجى اختيار المجهز قبل قبول الطلبية.'], 422);
        }
        if (!in_array($order->status, ['pending', 'approved'], true)) {
            return response()->json(['message' => 'لا يمكن قبول الطلبية إلا عندما تكون قيد الانتظار أو معتمدة.'], 400);
        }

        $assignedSupplierId = $request->input('assigned_supplier_id') ?: Auth::id();
        if ($order->status === 'approved' && !in_array(Auth::id(), [$order->supplier_id, $order->drug_store_id], true)) {
            return response()->json(['message' => 'هذه الطلبية معتمدة لمجهز محدد — لا يمكنك قبولها.'], 403);
        }
        $assignedSupplier = User::where('id', $assignedSupplierId)->first();
        if (!$assignedSupplier || !in_array($assignedSupplier->role, ['supplier', 'drug_store'], true)) {
            return response()->json(['message' => 'المجهز المختار غير صالح.'], 422);
        }

        $order->update([
            'status' => 'accepted',
            'supplier_id' => $assignedSupplierId,
        ]);

        OrderEvent::create([
            'order_id' => $order->id,
            'user_id' => Auth::id(),
            'event_type' => 'supplier_accepted_order',
            'note' => 'المجهز وافق على الطلبية.',
        ]);

        if ($order->pharmacy_id) {
            User::find($order->pharmacy_id)?->notify(new AppNotification(
                'order_accepted',
                'تم قبول طلبك',
                'تم قبول الطلبية رقم #' . $order->id . ' من قبل المجهز.',
                '/orders'
            ));
        }

        return response()->json($order->load(['orderItems.product', 'events.user']));
    }

    public function rejectOrder(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'note' => 'nullable|string|max:1000',
        ]);

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        $order->load('orderItems.product');

        // الرفض بعد الاعتماد: يعيد الطلب إلى المذخر لإعادة تحديد مجهز آخر بدل رفضه نهائياً.
        // تأمين المخزون المحجوز عند إنشاء الطلب يكون قد خُصم من الدفعات، لذا يجب
        // إعادته هنا لتفادي تسرب الكمية عند إعادة الطلب إلى حالة الانتظار.
        if ($order->status === 'approved') {
            DB::beginTransaction();
            try {
                foreach ($order->orderItems as $item) {
                    if ($item->listing_id) {
                        MarketplaceListing::where('id', $item->listing_id)->increment('quantity_for_sale', $item->quantity);
                    }

                    $product = $item->product;
                    if ($product) {
                        $batch = InventoryBatch::where('product_id', $item->product_id)
                            ->orderBy('expiry_date', 'desc')
                            ->first();

                        if ($batch) {
                            $batch->increment('quantity', $item->quantity);
                        } else {
                            InventoryBatch::create([
                                'product_id' => $item->product_id,
                                'batch_number' => 'RESTORE-' . $item->product_id . '-' . time(),
                                'barcode' => $product->barcode ?? 'RESTORE-' . $item->product_id,
                                'quantity' => $item->quantity,
                                'expiry_date' => $product->expiry_date ?? now()->addYear()->toDateString(),
                            ]);
                        }

                        $totalQty = InventoryBatch::where('product_id', $product->id)->sum('quantity');
                        $product->update(['quantity' => $totalQty]);
                    }
                }

                $order->update([
                    'status' => 'pending',
                    'supplier_id' => null,
                    'supplier_note' => trim($request->input('note') ?: '') ?: 'المجهز اعتذر عن تنفيذ الطلبية المعتمدة.',
                ]);

                OrderEvent::create([
                    'order_id' => $order->id,
                    'user_id' => Auth::id(),
                    'event_type' => 'supplier_declined_assigned_order',
                    'note' => $request->input('note') ?: 'المجهز اعتذر عن الطلبية المعتمدة وأعيدت للمذخر.',
                ]);

                $this->bonusService->releaseForOrder($order->id);

                DB::commit();
            } catch (\Exception $e) {
                DB::rollBack();
                return response()->json(['message' => $e->getMessage()], 400);
            }


            if ($order->drug_store_id) {
                User::find($order->drug_store_id)?->notify(new AppNotification(
                    'warning',
                    'مجهز اعتذر عن طلبية',
                    'اعتذر المجهز عن الطلبية رقم #' . $order->id . ' — أعد تحديد مجهز آخر.',
                    '/supplier/orders'
                ));
            }

            if ($order->pharmacy_id) {
                User::find($order->pharmacy_id)?->notify(new AppNotification(
                    'warning',
                    'تحديث على طلبك',
                    'اعتذر المجهز المعين عن الطلبية رقم #' . $order->id . ' — سيعيد المذخر تحديد مجهز آخر.',
                    '/orders'
                ));
            }

            return response()->json($order->fresh()->load(['orderItems.product', 'events.user']));
        }

        if (in_array($order->status, ['completed', 'returned', 'rejected'], true)) {
            return response()->json(['message' => 'لا يمكن رفض الطلبية في هذه الحالة.'], 400);
        }

        DB::beginTransaction();
        try {
            foreach ($order->orderItems as $item) {
                if ($item->listing_id) {
                    MarketplaceListing::where('id', $item->listing_id)->increment('quantity_for_sale', $item->quantity);
                }

                $product = $item->product;
                if ($product) {
                    $batch = InventoryBatch::where('product_id', $item->product_id)
                        ->orderBy('expiry_date', 'desc')
                        ->first();

                    if ($batch) {
                        $batch->increment('quantity', $item->quantity);
                    } else {
                        InventoryBatch::create([
                            'product_id' => $item->product_id,
                            'batch_number' => 'RESTORE-' . $item->product_id . '-' . time(),
                            'barcode' => $product->barcode ?? 'RESTORE-' . $item->product_id,
                            'quantity' => $item->quantity,
                            'expiry_date' => $product->expiry_date ?? now()->addYear()->toDateString(),
                        ]);
                    }

                    $totalQty = InventoryBatch::where('product_id', $product->id)->sum('quantity');
                    $product->update(['quantity' => $totalQty]);
                }
            }

            $order->update([
                'status' => 'rejected',
                'supplier_note' => trim($request->input('note') ?: '') ?: $order->supplier_note,
            ]);

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => Auth::id(),
                'event_type' => 'supplier_rejected_order',
                'note' => $request->input('note') ?: 'المجهز رفض الطلبية.',
            ]);

            if ($order->pharmacy_id) {
                User::find($order->pharmacy_id)?->notify(new AppNotification(
                    'warning',
                    'O�U. O�U?O OU,O�U,O"U�',
                    'O�U. O�U?O OU,O�U,O"USOc O�U,U. #' . $order->id . ' �?" ' . ($request->input('note') ?: 'O"O_U^U+ O3O"O"'),
                    '/orders'
                ));
            }

            $this->bonusService->releaseForOrder($order->id);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }

        return response()->json($order->fresh()->load(['orderItems.product', 'events.user']));
    }

    public function startOrder(int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        $order->load('orderItems');
        if ($order->status !== 'accepted') {
            return response()->json(['message' => 'لا يمكن بدء التجهيز إلا بعد قبول الطلبية.'], 422);
        }

        $order->update([
            'status' => 'preparing',
            'supplier_started_at' => $order->supplier_started_at ?: now(),
        ]);

        OrderEvent::create([
            'order_id' => $order->id,
            'user_id' => Auth::id(),
            'event_type' => 'supplier_started_order',
            'note' => 'المجهز بدأ تجهيز الطلبية.',
        ]);

        if ($order->pharmacy_id) {
            User::find($order->pharmacy_id)?->notify(new AppNotification(
                'info',
                'بدأ تجهيز طلبك',
                'بدأ المجهز بتجهيز الطلبية رقم #' . $order->id,
                '/orders'
            ));
        }

        return response()->json($order->load(['orderItems.product', 'events.user']));
    }

    public function completeOrder(int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        if (!in_array($order->status, ['accepted', 'preparing'], true)) {
            return response()->json(['message' => 'لا يمكن إكمال الطلبية إلا بعد البدء في التجهيز.'], 422);
        }

        $order->update([
            'status' => 'completed',
            'supplier_completed_at' => now(),
        ]);

        OrderEvent::create([
            'order_id' => $order->id,
            'user_id' => Auth::id(),
            'event_type' => 'supplier_completed_order',
            'note' => 'تم إكمال الطلبية من قبل المجهز.',
        ]);

        if ($order->pharmacy_id) {
            User::find($order->pharmacy_id)?->notify(new AppNotification(
                'order_completed',
                'اكتمل طلبك',
                'تم إكمال الطلبية رقم #' . $order->id . ' وإضافتها إلى مخزونك.',
                '/orders'
            ));
        }

        // If order is from a pharmacy role, add items to pharmacy inventory
        $this->addToPharmacyInventory($order);

        return response()->json($order->load(['orderItems.product', 'events.user']));
    }

    public function returnOrder(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'note' => 'nullable|string|max:1000',
        ]);

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        if (in_array($order->status, ['cancelled', 'rejected'], true)) {
            return response()->json(['message' => 'Order cannot be returned'], 400);
        }

        $order->load('orderItems.product');

        DB::beginTransaction();
        try {
            // Restore BOTH purchased and bonus items to the supplier's
            // inventory_batches. Bonus items were deducted at order creation
            // (see OrderController::store), so they must be restored here too,
            // otherwise that bonus stock is silently lost on return.
            foreach ($order->orderItems as $item) {
                if ($item->listing_id) {
                    MarketplaceListing::where('id', $item->listing_id)
                        ->increment('quantity_for_sale', $item->quantity);
                }

                $product = $item->product;
                if ($product) {
                    $this->bonusService->restoreToInventoryBatch($product, (int) $item->quantity);
                }
            }

            $order->update([
                'status' => 'returned',
                'supplier_note' => trim($request->input('note') ?: '') ?: $order->supplier_note,
            ]);

            OrderEvent::create([
                'order_id' => $order->id,
                'user_id' => Auth::id(),
                'event_type' => 'supplier_returned_order',
                'note' => $request->input('note') ?: 'تم إرجاع الطلبية من قبل المجهز.',
            ]);

            $this->bonusService->releaseForOrder($order->id);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }

        return response()->json($order->load(['orderItems.product', 'events.user']));
    }

    public function updateNote(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'note' => 'nullable|string|max:1000',
        ]);

        $order = $this->findAccessibleOrder($id);
        if (!$order) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }
        $order->update([
            'supplier_note' => $request->input('note'),
        ]);

        OrderEvent::create([
            'order_id' => $order->id,
            'user_id' => Auth::id(),
            'event_type' => 'supplier_note_updated',
            'note' => $request->input('note') ?: 'تم حذف الملاحظة.',
        ]);

        return response()->json($order->load(['orderItems.product', 'events.user']));
    }

    public function toggleOrderItem(Request $request, int $id)
    {
        $user = $this->authorizeSupplierActor();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $orderItem = OrderItem::findOrFail($id);
        $order = $orderItem->order;
        if (!$order || ($order->supplier_id !== Auth::id() && $order->drug_store_id !== Auth::id())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $orderItem->update([
            'is_prepared' => !$orderItem->is_prepared,
        ]);

        OrderEvent::create([
            'order_id' => $orderItem->order_id,
            'user_id' => Auth::id(),
            'event_type' => $orderItem->is_prepared ? 'supplier_prepared_item' : 'supplier_unprepared_item',
            'note' => ($orderItem->is_prepared ? 'تم تجهيز مادة: ' : 'تم إلغاء تجهيز مادة: ') . ($orderItem->product?->name ?? ''),
            'meta' => ['order_item_id' => $orderItem->id],
        ]);

        return response()->json($orderItem);
    }

    protected function addToPharmacyInventory(Order $order): void
    {
        $pharmacy = $order->pharmacy;
        if (!$pharmacy || $pharmacy->role !== 'pharmacy') {
            return;
        }

        $order->load('orderItems.product');

        foreach ($order->orderItems as $item) {
            $product = $item->product;
            if (!$product) continue;

            // Bonus items were given to the pharmacy for free by the
            // supplier (e.g. "buy 10 get 2 free") - they were already
            // deducted from the supplier's stock when the order was placed
            // (see OrderController::store). They must still land in the
            // pharmacy's own inventory, just at zero cost, otherwise the
            // bonus stock silently disappears instead of being usable/sellable.
            $costPrice = $item->is_bonus ? 0 : ($item->price ?: ($product->price ?: 0));
            // Bonus stock costs the pharmacy nothing, but it should still be
            // sold at the normal market price (that's the whole point of the
            // bonus) - base the suggested retail price on the real product
            // price rather than on the zero cost.
            $retailBasis = $item->is_bonus ? ($product->price ?: 0) : $costPrice;

            $batch = InventoryBatch::where('product_id', $item->product_id)
                ->orderBy('expiry_date', 'asc')
                ->first();

            $batchNumber = $batch?->batch_number ?? ('BATCH-' . $item->product_id . '-' . time());

            $existing = PharmacyInventory::where('pharmacy_id', $pharmacy->id)
                ->where('product_id', $item->product_id)
                ->where('batch_number', $batchNumber)
                ->where('expiry_date', $product->expiry_date)
                ->first();

            if ($existing) {
                $existing->increment('stock_quantity', $item->quantity);
            } else {
                PharmacyInventory::create([
                    'pharmacy_id' => $pharmacy->id,
                    'product_id' => $item->product_id,
                    'order_id' => $order->id,
                    'listing_id' => $item->listing_id,
                    'warehouse_id' => $batch?->warehouse_id,
                    'batch_number' => $batchNumber,
                    'expiry_date' => $product->expiry_date,
                    'stock_quantity' => $item->quantity,
                    'retail_price' => $retailBasis * 1.2,
                    'cost_price' => $costPrice,
                    'minimum_stock_threshold' => $product->min_stock_threshold ?? 10,
                    'is_bonus_stock' => (bool) $item->is_bonus,
                ]);
            }
        }

        Log::info("PharmacyInventory: Added items from order #{$order->id} to pharmacy #{$pharmacy->id}");
    }
}
