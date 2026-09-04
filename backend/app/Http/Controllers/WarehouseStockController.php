<?php

namespace App\Http\Controllers;

use App\Models\InventoryBatch;
use App\Models\PharmacyInventory;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\Warehouse;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * Warehouse stock operations: per-warehouse stock views, receiving stock,
 * and transfers between warehouses. Uses database transactions + row locking
 * so stock is never duplicated or lost, and preserves batch/expiry/cost/FEFO.
 */
class WarehouseStockController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }

    /**
     * Stock view for the drug_store's warehouse inventory, grouped by
     * warehouse and product with batch detail (FEFO ordered).
     */
    public function byWarehouse(Request $request, int $warehouseId)
    {
        $warehouse = Warehouse::where('id', $warehouseId)->where('user_id', Auth::id())->first();
        if (!$warehouse) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $search = trim((string) $request->input('search', ''));

        $batches = InventoryBatch::with('product')
            ->where('warehouse_id', $warehouseId)
            ->when($search !== '', function ($q) use ($search) {
                $q->whereHas('product', function ($p) use ($search) {
                    $p->where('name', 'like', "%{$search}%")
                        ->orWhere('scientific_name', 'like', "%{$search}%")
                        ->orWhere('barcode', 'like', "%{$search}%");
                });
            })
            ->orderBy('expiry_date', 'asc')
            ->get();

        $grouped = $batches->groupBy('product_id')->map(function ($bs) {
            $first = $bs->first();
            $available = $bs->sum('quantity');
            return [
                'product_id' => $first->product_id,
                'product' => $first->product,
                'total_quantity' => $available,
                'batches' => $bs->map(fn ($b) => [
                    'id' => $b->id,
                    'batch_number' => $b->batch_number,
                    'barcode' => $b->barcode,
                    'quantity' => $b->quantity,
                    'expiry_date' => $b->expiry_date?->format('Y-m-d'),
                    'expiry_status' => $b->expiry_status,
                ])->values(),
            ];
        })->values();

        return response()->json([
            'warehouse' => $warehouse->load('inventoryBatches'),
            'total_products' => $grouped->count(),
            'total_quantity' => $grouped->sum('total_quantity'),
            'stock' => $grouped,
        ]);
    }

    /**
     * Receive stock into a warehouse (creates/extends an inventory_batches row).
     */
    public function receive(Request $request, int $warehouseId)
    {
        $warehouse = Warehouse::where('id', $warehouseId)->where('user_id', Auth::id())->first();
        if (!$warehouse) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'product_id' => 'required|exists:products,id',
            'batch_number' => 'required|string|max:255',
            'quantity' => 'required|integer|min:1',
            'expiry_date' => 'required|date',
            'barcode' => 'nullable|string',
            'note' => 'nullable|string|max:1000',
        ]);

        $product = Product::where('id', $request->product_id)->where('user_id', Auth::id())->first();
        if (!$product) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        DB::beginTransaction();
        try {
            $existing = InventoryBatch::where('product_id', $product->id)
                ->where('warehouse_id', $warehouseId)
                ->where('batch_number', $request->batch_number)
                ->lockForUpdate()
                ->first();

            if ($existing) {
                $existing->increment('quantity', $request->quantity);
                $batch = $existing;
            } else {
                $batch = InventoryBatch::create([
                    'product_id' => $product->id,
                    'warehouse_id' => $warehouseId,
                    'batch_number' => $request->batch_number,
                    'barcode' => $request->barcode,
                    'quantity' => $request->quantity,
                    'expiry_date' => $request->expiry_date,
                ]);
            }

            $this->bonusService->syncProductQuantity($product);

            StockMovement::create([
                'user_id' => Auth::id(),
                'warehouse_id' => $warehouseId,
                'product_id' => $product->id,
                'inventory_batch_id' => $batch->id,
                'type' => 'in',
                'quantity' => $request->quantity,
                'batch_number' => $batch->batch_number,
                'expiry_date' => $request->expiry_date,
                'reference_type' => 'warehouse_receive',
                'note' => $request->note,
                'created_by' => Auth::id(),
            ]);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }

        return response()->json($batch->load('product'), 201);
    }

    /**
     * Transfer a quantity of a product between two warehouses owned by the
     * same user. Deducts from the source (FEFO) with locking and re-creates or
     * extends the matching destination batch, logging both legs.
     */
    public function transfer(Request $request)
    {
        $request->validate([
            'product_id' => 'required|exists:products,id',
            'from_warehouse_id' => 'required|exists:warehouses,id',
            'to_warehouse_id' => 'required|exists:warehouses,id|different:from_warehouse_id',
            'quantity' => 'required|integer|min:1',
            'batch_number' => 'nullable|string|max:255',
            'note' => 'nullable|string|max:1000',
        ]);

        $userId = Auth::id();

        $from = Warehouse::where('id', $request->from_warehouse_id)->where('user_id', $userId)->first();
        $to = Warehouse::where('id', $request->to_warehouse_id)->where('user_id', $userId)->first();
        if (!$from || !$to) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $product = Product::where('id', $request->product_id)->where('user_id', $userId)->first();
        if (!$product) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        DB::beginTransaction();
        try {
            $remaining = $request->quantity;
            $deductedFrom = [];

            // Deduct from source batches FEFO with locking.
            $sourceBatches = InventoryBatch::where('product_id', $product->id)
                ->where('warehouse_id', $from->id)
                ->where('quantity', '>', 0)
                ->orderBy('expiry_date', 'asc')
                ->lockForUpdate()
                ->get();

            if ($sourceBatches->sum('quantity') < $request->quantity) {
                throw new \Exception('Insufficient stock in source warehouse');
            }

            foreach ($sourceBatches as $batch) {
                if ($remaining <= 0) {
                    break;
                }
                $deduct = min($remaining, (int) $batch->quantity);
                $batch->decrement('quantity', $deduct);
                $deductedFrom[] = [
                    'batch' => $batch,
                    'qty' => $deduct,
                    'expiry_date' => $batch->expiry_date,
                    'batch_number' => $batch->batch_number,
                ];
                $remaining -= $deduct;
            }

            // Add to destination, preserving batch/expiry; merge matching
            // destination batches to avoid duplicate rows.
            foreach ($deductedFrom as $entry) {
                $destBatchNumber = $request->batch_number ?: $entry['batch_number'];
                $srcExpiry = $entry['expiry_date'];
                // Normalise expiry to a Y-m-d string whether the model casts it
                // to Carbon or returns a plain date string (SQLite).
                $srcExpiryStr = $srcExpiry instanceof \Carbon\CarbonInterface
                    ? $srcExpiry->toDateString()
                    : (string) $srcExpiry;
                $dest = InventoryBatch::where('product_id', $product->id)
                    ->where('warehouse_id', $to->id)
                    ->where('batch_number', $destBatchNumber)
                    ->where('expiry_date', $srcExpiryStr)
                    ->lockForUpdate()
                    ->first();

                if ($dest) {
                    $dest->increment('quantity', $entry['qty']);
                } else {
                    $dest = InventoryBatch::create([
                        'product_id' => $product->id,
                        'warehouse_id' => $to->id,
                        'batch_number' => $destBatchNumber,
                        'barcode' => $entry['batch']->barcode,
                        'quantity' => $entry['qty'],
                        'expiry_date' => $entry['expiry_date'],
                    ]);
                }

                StockMovement::create([
                    'user_id' => $userId,
                    'from_warehouse_id' => $from->id,
                    'to_warehouse_id' => $to->id,
                    'product_id' => $product->id,
                    'inventory_batch_id' => $entry['batch']->id,
                    'type' => 'transfer_out',
                    'quantity' => $entry['qty'],
                    'batch_number' => $entry['batch']->batch_number,
                    'expiry_date' => $entry['expiry_date'],
                    'note' => $request->note,
                    'created_by' => $userId,
                ]);

                StockMovement::create([
                    'user_id' => $userId,
                    'from_warehouse_id' => $from->id,
                    'to_warehouse_id' => $to->id,
                    'product_id' => $product->id,
                    'inventory_batch_id' => $dest->id,
                    'type' => 'transfer_in',
                    'quantity' => $entry['qty'],
                    'batch_number' => $dest->batch_number,
                    'expiry_date' => $dest->expiry_date,
                    'note' => $request->note,
                    'created_by' => $userId,
                ]);
            }

            $this->bonusService->syncProductQuantity($product);
            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => $e->getMessage()], 400);
        }

        return response()->json(['message' => 'Stock transferred successfully']);
    }

    /**
     * Movement history for the current user.
     */
    public function movements(Request $request)
    {
        $limit = min((int) $request->input('limit', 200), 500);

        $movements = StockMovement::with(['product:id,name', 'fromWarehouse:id,name', 'toWarehouse:id,name', 'warehouse:id,name'])
            ->where('user_id', Auth::id())
            ->orderBy('id', 'desc')
            ->limit($limit)
            ->get();

        return response()->json($movements);
    }

    /**
     * Overview of all warehouses with their stock totals for the current user.
     */
    public function overview()
    {
        $warehouses = Warehouse::with('inventoryBatches')->where('user_id', Auth::id())->get();

        $result = $warehouses->map(function ($warehouse) {
            $batches = $warehouse->inventoryBatches;
            return [
                'id' => $warehouse->id,
                'name' => $warehouse->name,
                'location' => $warehouse->location,
                'description' => $warehouse->description,
                'is_active' => $warehouse->is_active,
                'total_products' => $batches->unique('product_id')->count(),
                'total_quantity' => (int) $batches->sum('quantity'),
            ];
        });

        return response()->json($result);
    }
}
