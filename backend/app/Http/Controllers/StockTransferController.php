<?php

namespace App\Http\Controllers;

use App\Models\InventoryBatch;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\Warehouse;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * Branch-to-branch stock transfers with a full approval workflow:
 * draft -> requested -> approved -> shipped -> received (or cancelled).
 * Stock is only physically moved on "receive", using atomic FEFO transfer.
 */
class StockTransferController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }

    public function index(Request $request)
    {
        $query = StockTransfer::with(['fromWarehouse:id,name', 'toWarehouse:id,name', 'items.product:id,name'])
            ->where('user_id', Auth::id());

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('search')) {
            $q = '%' . $request->input('search') . '%';
            $query->where(function ($qb) use ($q) {
                $qb->where('reference', 'like', $q)
                    ->orWhereHas('fromWarehouse', fn($w) => $w->where('name', 'like', $q))
                    ->orWhereHas('toWarehouse', fn($w) => $w->where('name', 'like', $q));
            });
        }

        return response()->json(
            $query->orderBy('id', 'desc')->paginate($request->integer('per_page', 20))
        );
    }

    public function show($id)
    {
        $transfer = StockTransfer::with(['fromWarehouse', 'toWarehouse', 'items.product', 'user:id,name'])
            ->where('user_id', Auth::id())
            ->findOrFail($id);

        return response()->json($transfer);
    }

    /**
     * Create a new transfer record (draft) with its line items.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'from_warehouse_id' => 'required|exists:warehouses,id',
            'to_warehouse_id' => 'required|exists:warehouses,id|different:from_warehouse_id',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.batch_number' => 'nullable|string|max:255',
            'items.*.note' => 'nullable|string|max:1000',
            'status_note' => 'nullable|string|max:1000',
        ]);

        $this->authorizeWarehouses($request->from_warehouse_id, $request->to_warehouse_id);
        $this->authorizeProducts($validated['items']);

        $transfer = DB::transaction(function () use ($validated) {
            $transfer = StockTransfer::create([
                'user_id' => Auth::id(),
                'reference' => 'TRF-' . strtoupper(substr(md5(uniqid()), 0, 8)),
                'from_warehouse_id' => $validated['from_warehouse_id'],
                'to_warehouse_id' => $validated['to_warehouse_id'],
                'status' => 'draft',
                'status_note' => $validated['status_note'] ?? null,
            ]);

            foreach ($validated['items'] as $item) {
                StockTransferItem::create([
                    'stock_transfer_id' => $transfer->id,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'batch_number' => $item['batch_number'] ?? null,
                    'note' => $item['note'] ?? null,
                ]);
            }

            return $transfer;
        });

        return response()->json($transfer->load(['items.product', 'fromWarehouse', 'toWarehouse']), 201);
    }

    /**
     * Update a draft transfer: change warehouses or replace line items.
     */
    public function update(Request $request, $id)
    {
        $transfer = StockTransfer::where('user_id', Auth::id())->findOrFail($id);

        if (!in_array($transfer->status, ['draft'])) {
            return response()->json(['message' => 'لا يمكن تعديل تحويل بعد إرساله.'], 422);
        }

        $validated = $request->validate([
            'from_warehouse_id' => 'sometimes|exists:warehouses,id',
            'to_warehouse_id' => 'sometimes|exists:warehouses,id|different:from_warehouse_id',
            'items' => 'sometimes|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.batch_number' => 'nullable|string|max:255',
            'items.*.note' => 'nullable|string|max:1000',
            'status_note' => 'nullable|string|max:1000',
        ]);

        DB::transaction(function () use ($validated, $transfer) {
            if (isset($validated['from_warehouse_id'])) {
                $this->authorizeWarehouses($validated['from_warehouse_id'], $transfer->to_warehouse_id);
                $transfer->from_warehouse_id = $validated['from_warehouse_id'];
            }
            if (isset($validated['to_warehouse_id'])) {
                $this->authorizeWarehouses($transfer->from_warehouse_id, $validated['to_warehouse_id']);
                $transfer->to_warehouse_id = $validated['to_warehouse_id'];
            }
            if (array_key_exists('status_note', $validated)) {
                $transfer->status_note = $validated['status_note'];
            }
            $transfer->save();

            if (isset($validated['items'])) {
                $this->authorizeProducts($validated['items']);
                $transfer->items()->delete();
                foreach ($validated['items'] as $item) {
                    StockTransferItem::create([
                        'stock_transfer_id' => $transfer->id,
                        'product_id' => $item['product_id'],
                        'quantity' => $item['quantity'],
                        'batch_number' => $item['batch_number'] ?? null,
                        'note' => $item['note'] ?? null,
                    ]);
                }
            }
        });

        return response()->json($transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    /**
     * Runtime status transition helper that persists the metadata.
     */
    protected function transition(StockTransfer $transfer, string $to, string $actorField, string $dateField, ?string $note = null): void
    {
        $transfer->status = $to;
        if ($actorField) {
            $transfer->{$actorField} = Auth::id();
        }
        if ($dateField) {
            $transfer->{$dateField} = now();
        }
        if ($note !== null) {
            $transfer->status_note = $note;
        }
        $transfer->save();
    }

    public function request(Request $request, $id)
    {
        $transfer = StockTransfer::where('user_id', Auth::id())->findOrFail($id);
        if ($transfer->status !== 'draft') {
            return response()->json(['message' => 'يجب أن يكون التحويل مسودة لإرساله.'], 422);
        }
        if ($transfer->items()->count() === 0) {
            return response()->json(['message' => 'أضف أصنافاً قبل إرسال التحويل.'], 422);
        }

        $request->validate(['status_note' => 'nullable|string|max:1000']);
        $this->transition($transfer, 'requested', 'requested_by', 'requested_at', $request->input('status_note'));

        return response()->json($transfer->load(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    public function approve(Request $request, $id)
    {
        $transfer = StockTransfer::where('user_id', Auth::id())->findOrFail($id);
        if ($transfer->status !== 'requested') {
            return response()->json(['message' => 'لا يمكن الموافقة إلا على تحويل بحالة "مطلوب".'], 422);
        }

        $request->validate(['status_note' => 'nullable|string|max:1000']);
        $this->transition($transfer, 'approved', 'approved_by', 'approved_at', $request->input('status_note'));

        return response()->json($transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    public function ship(Request $request, $id)
    {
        $transfer = StockTransfer::where('user_id', Auth::id())->findOrFail($id);
        if ($transfer->status !== 'approved') {
            return response()->json(['message' => 'لا يمكن الشحن إلا بعد الموافقة.'], 422);
        }

        // Verify source has enough stock before shipping.
        foreach ($transfer->items as $item) {
            $available = InventoryBatch::where('product_id', $item->product_id)
                ->where('warehouse_id', $transfer->from_warehouse_id)
                ->sum('quantity');

            if ($available < $item->quantity) {
                return response()->json([
                    'message' => "مخزون غير كافٍ في الفرع المرسل: {$item->product->name} (متوفر {$available}، مطلوب {$item->quantity}).",
                ], 422);
            }
        }

        $request->validate(['status_note' => 'nullable|string|max:1000']);
        $this->transition($transfer, 'shipped', 'shipped_by', 'shipped_at', $request->input('status_note'));

        return response()->json($transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    /**
     * Receive a shipped transfer: physically moves the stock (atomic FEFO
     * transfer preserving batch/expiry/cost) and marks the transfer received.
     */
    public function receive($id)
    {
        $transfer = StockTransfer::with('items.product')->where('user_id', Auth::id())->findOrFail($id);

        if ($transfer->status !== 'shipped') {
            return response()->json(['message' => 'لا يمكن الاستلام إلا بعد الشحن.'], 422);
        }

        DB::beginTransaction();
        try {
            foreach ($transfer->items as $item) {
                $this->doAtomicTransfer($transfer, $item);
            }

            $this->transition($transfer, 'received', 'received_by', 'received_at', 'تم استلام التحويل.');

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }

        return response()->json($transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    public function cancel(Request $request, $id)
    {
        $transfer = StockTransfer::where('user_id', Auth::id())->findOrFail($id);

        if (!in_array($transfer->status, ['draft', 'requested', 'approved'])) {
            return response()->json(['message' => 'لا يمكن إلغاء تحويل تم شحنه أو استلامه.'], 422);
        }

        $request->validate(['status_note' => 'nullable|string|max:1000']);
        $this->transition($transfer, 'cancelled', null, null, $request->input('status_note') ?? 'تم الإلغاء.');

        return response()->json($transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']));
    }

    /**
     * Atomic FEFO transfer for one line: deduct from source (earliest expiry
     * first), re-create/extend the matching destination batch, log both legs.
     */
    protected function doAtomicTransfer(StockTransfer $transfer, StockTransferItem $item): void
    {
        $product = $item->product;
        $remaining = (int) $item->quantity;
        $deductedFrom = [];

        $sourceBatches = InventoryBatch::where('product_id', $product->id)
            ->where('warehouse_id', $transfer->from_warehouse_id)
            ->where('quantity', '>', 0)
            ->orderBy('expiry_date', 'asc')
            ->lockForUpdate()
            ->get();

        if ($sourceBatches->sum('quantity') < $item->quantity) {
            throw new \Exception("مخزون غير كافٍ في الفرع المرسل: {$product->name}.");
        }

        foreach ($sourceBatches as $batch) {
            if ($remaining <= 0) {
                break;
            }
            $deduct = min($remaining, (int) $batch->quantity);
            $batch->decrement('quantity', $deduct);
            $deductedFrom[] = ['batch' => $batch, 'qty' => $deduct];
            $remaining -= $deduct;
        }

        foreach ($deductedFrom as $entry) {
            $srcBatch = $entry['batch'];
            $destBatchNumber = $item->batch_number ?: $srcBatch->batch_number;
            $srcExpiryStr = $srcBatch->expiry_date instanceof \Carbon\CarbonInterface
                ? $srcBatch->expiry_date->toDateString()
                : (string) $srcBatch->expiry_date;

            $dest = InventoryBatch::where('product_id', $product->id)
                ->where('warehouse_id', $transfer->to_warehouse_id)
                ->where('batch_number', $destBatchNumber)
                ->where('expiry_date', $srcExpiryStr)
                ->lockForUpdate()
                ->first();

            if ($dest) {
                $dest->increment('quantity', $entry['qty']);
            } else {
                $dest = InventoryBatch::create([
                    'product_id' => $product->id,
                    'warehouse_id' => $transfer->to_warehouse_id,
                    'batch_number' => $destBatchNumber,
                    'barcode' => $srcBatch->barcode,
                    'quantity' => $entry['qty'],
                    'expiry_date' => $srcBatch->expiry_date,
                ]);
            }

            StockMovement::create([
                'user_id' => Auth::id(),
                'from_warehouse_id' => $transfer->from_warehouse_id,
                'to_warehouse_id' => $transfer->to_warehouse_id,
                'product_id' => $product->id,
                'inventory_batch_id' => $srcBatch->id,
                'type' => 'transfer_out',
                'quantity' => $entry['qty'],
                'batch_number' => $srcBatch->batch_number,
                'expiry_date' => $srcBatch->expiry_date,
                'note' => 'تحويل ' . $transfer->reference,
                'created_by' => Auth::id(),
            ]);

            StockMovement::create([
                'user_id' => Auth::id(),
                'from_warehouse_id' => $transfer->from_warehouse_id,
                'to_warehouse_id' => $transfer->to_warehouse_id,
                'product_id' => $product->id,
                'inventory_batch_id' => $dest->id,
                'type' => 'transfer_in',
                'quantity' => $entry['qty'],
                'batch_number' => $dest->batch_number,
                'expiry_date' => $dest->expiry_date,
                'note' => 'تحويل ' . $transfer->reference,
                'created_by' => Auth::id(),
            ]);
        }

        $this->bonusService->syncProductQuantity($product);
    }

    protected function authorizeWarehouses(int $fromId, int $toId): void
    {
        $owned = Warehouse::where('user_id', Auth::id())->whereIn('id', [$fromId, $toId])->count();
        if ($owned !== 2) {
            abort(403, 'Unauthorized');
        }
    }

    protected function authorizeProducts(array $items): void
    {
        $ids = array_unique(array_column($items, 'product_id'));
        $owned = Product::where('user_id', Auth::id())->whereIn('id', $ids)->count();
        if ($owned !== count($ids)) {
            abort(403, 'Unauthorized');
        }
    }
}
