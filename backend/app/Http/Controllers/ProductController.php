<?php

namespace App\Http\Controllers;

use App\Models\Product;
use App\Models\InventoryBatch;
use App\Services\DemandForecastingService;
use App\Support\AppCache;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Carbon\Carbon;

class ProductController extends Controller
{
    protected $forecastingService;

    public function __construct(DemandForecastingService $forecastingService)
    {
        $this->forecastingService = $forecastingService;
    }

    public function index(Request $request)
    {
        $query = Product::with(['inventoryBatches' => function($query) {
            $query->orderBy('expiry_date', 'asc');
        }]);

        $user = Auth::user();

        if ($user->role !== 'admin') {
            $query->where('user_id', $user->id);

            if ($user->role === 'cashier' && $user->parent_id) {
                $query->orWhere('user_id', $user->parent_id);
            }
        }

        $products = $query->where('quantity', '>', 0)->orderBy('name')->get();
        return response()->json($products);
    }

    public function getByBarcode(string $barcode)
    {
        $user = Auth::user();

        // Cache scope: admin sees everything, cashier sees own + parent store.
        $scope = $user->role === 'admin'
            ? 'all'
            : implode('.', array_filter([$user->id, $user->parent_id]));

        $batch = AppCache::rememberVersioned(
            'products',
            "barcode.{$scope}.{$barcode}",
            30,
            function () use ($barcode, $user) {
                return $this->resolveBatchByBarcode($barcode, $user);
            }
        );

        if (!$batch) {
            return response()->json(['error' => 'Product not found'], 404);
        }

        return response()->json($batch);
    }

    protected function resolveBatchByBarcode(string $barcode, $user)
    {
        $batchQuery = InventoryBatch::with('product')
            ->where('barcode', $barcode)
            ->where('quantity', '>', 0);

        if ($user->role !== 'admin') {
            $batchQuery->whereHas('product', function ($q) use ($user) {
                $q->where('user_id', $user->id);
                if ($user->role === 'cashier' && $user->parent_id) {
                    $q->orWhere('user_id', $user->parent_id);
                }
            });
        }

        $batch = $batchQuery->orderBy('expiry_date', 'asc')->first();

        if (!$batch) {
            $productQuery = Product::where('barcode', $barcode);
            if ($user->role !== 'admin') {
                $productQuery->where(function ($q) use ($user) {
                    $q->where('user_id', $user->id);
                    if ($user->role === 'cashier' && $user->parent_id) {
                        $q->orWhere('user_id', $user->parent_id);
                    }
                });
            }
            $product = $productQuery->first();
            if (!$product) {
                return null;
            }
            $batch = InventoryBatch::with('product')
                ->where('product_id', $product->id)
                ->where('quantity', '>', 0)
                ->orderBy('expiry_date', 'asc')
                ->first();
        }

        return $batch;
    }

    public function getExpiringSoon()
    {
        $sixMonthsFromNow = Carbon::now()->addMonths(6);
        
        $query = InventoryBatch::with('product')
            ->where('expiry_date', '<=', $sixMonthsFromNow)
            ->where('expiry_date', '>', Carbon::now())
            ->where('quantity', '>', 0);

        $user = Auth::user();

        if ($user->role !== 'admin') {
            $query->whereHas('product', function ($q) use ($user) {
                $q->where('user_id', $user->id);

                if ($user->role === 'cashier' && $user->parent_id) {
                    $q->orWhere('user_id', $user->parent_id);
                }
            });
        }

        $expiringProducts = $query->orderBy('expiry_date', 'asc')->get();

        return response()->json($expiringProducts);
    }

    public function getCriticalShortages()
    {
        $shortages = $this->forecastingService->getCriticalShortages(Auth::id());
        return response()->json($shortages);
    }

    public function getBatches(int $productId)
    {
        $product = Product::findOrFail($productId);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $batches = InventoryBatch::where('product_id', $productId)
            ->orderBy('expiry_date', 'asc')
            ->get();

        return response()->json($batches);
    }

    public function addBatch(Request $request, int $productId)
    {
        $product = Product::findOrFail($productId);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'batch_number' => 'required|string|max:255',
            'barcode' => 'nullable|string',
            'quantity' => 'required|integer|min:1',
            'expiry_date' => 'required|date',
            'warehouse_id' => 'nullable|exists:warehouses,id',
        ]);

        if ($request->warehouse_id) {
            $wh = \App\Models\Warehouse::where('id', $request->warehouse_id)
                ->where('user_id', Auth::id())->first();
            if (!$wh) {
                return response()->json(['message' => 'Unauthorized'], 403);
            }
        }

        $batch = InventoryBatch::create([
            'product_id' => $productId,
            'warehouse_id' => $request->warehouse_id,
            'batch_number' => $request->batch_number,
            'barcode' => $request->barcode,
            'quantity' => $request->quantity,
            'expiry_date' => $request->expiry_date,
        ]);

        \App\Models\StockMovement::create([
            'user_id' => Auth::id(),
            'warehouse_id' => $request->warehouse_id,
            'product_id' => $productId,
            'inventory_batch_id' => $batch->id,
            'type' => 'in',
            'quantity' => $request->quantity,
            'batch_number' => $batch->batch_number,
            'expiry_date' => $request->expiry_date,
            'reference_type' => 'product_batch',
            'created_by' => Auth::id(),
        ]);

        $totalQuantity = InventoryBatch::where('product_id', $productId)->sum('quantity');
        $product->update(['quantity' => $totalQuantity]);

        return response()->json($batch, 201);
    }

    public function updateBatch(Request $request, int $batchId)
    {
        $batch = InventoryBatch::findOrFail($batchId);
        $product = Product::findOrFail($batch->product_id);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'batch_number' => 'string|max:255',
            'barcode' => 'nullable|string',
            'quantity' => 'integer|min:0',
            'expiry_date' => 'date',
        ]);

        $batch->update($request->all());

        $totalQuantity = InventoryBatch::where('product_id', $batch->product_id)->sum('quantity');
        $product->update(['quantity' => $totalQuantity]);

        return response()->json($batch);
    }

    public function deleteBatch(int $batchId)
    {
        $batch = InventoryBatch::findOrFail($batchId);
        $product = Product::findOrFail($batch->product_id);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $batch->delete();

        $totalQuantity = InventoryBatch::where('product_id', $batch->product_id)->sum('quantity');
        $product->update(['quantity' => $totalQuantity]);

        return response()->json(['message' => 'Batch deleted successfully']);
    }

    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'scientific_name' => 'required|string|max:255',
            'price' => 'required|numeric|min:0',
            'quantity' => 'required|integer|min:0',
            'expiry_date' => 'required|date',
            'bonus_quantity' => 'nullable|integer|min:0',
            'bonus_threshold' => 'nullable|integer|min:0',
            'barcode' => 'nullable|string',
            'image' => 'nullable|image|mimes:jpeg,png,jpg|max:10240',
        ]);

        $imagePath = null;
        if ($request->hasFile('image')) {
            $imagePath = $request->file('image')->store('product-images', 'public');
        }

        $product = Product::create([
            'user_id' => Auth::id(),
            'name' => $request->name,
            'scientific_name' => $request->scientific_name,
            'price' => $request->price,
            'quantity' => $request->quantity,
            'expiry_date' => $request->expiry_date,
            'bonus_quantity' => $request->bonus_quantity ?? 0,
            'bonus_threshold' => $request->bonus_threshold ?? 0,
            'barcode' => $request->barcode,
            'image_path' => $imagePath,
        ]);

        if ($request->quantity > 0) {
            InventoryBatch::create([
                'product_id' => $product->id,
                'batch_number' => 'BATCH-' . $product->id,
                'barcode' => $request->barcode ?? 'BATCH-' . $product->id,
                'expiry_date' => $request->expiry_date,
                'quantity' => $request->quantity,
            ]);
        }

        return response()->json($product->load('inventoryBatches'), 201);
    }

    public function update(Request $request, int $id)
    {
        $product = Product::findOrFail($id);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'name' => 'string|max:255',
            'scientific_name' => 'string|max:255',
            'price' => 'numeric|min:0',
            'quantity' => 'integer|min:0',
            'expiry_date' => 'date',
            'bonus_quantity' => 'nullable|integer|min:0',
            'bonus_threshold' => 'nullable|integer|min:0',
            'barcode' => 'nullable|string',
            'image' => 'nullable|image|mimes:jpeg,png,jpg|max:10240',
        ]);

        if ($request->hasFile('image')) {
            if ($product->image_path) {
                Storage::disk('public')->delete($product->image_path);
            }
            $validated['image_path'] = $request->file('image')->store('product-images', 'public');
        }

        $product->update($validated);
        return response()->json($product->load('inventoryBatches'));
    }

    public function destroy(int $id)
    {
        $product = Product::findOrFail($id);
        
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $product->delete();
        return response()->json(['message' => 'Product deleted successfully']);
    }
}
