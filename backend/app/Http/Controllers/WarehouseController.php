<?php

namespace App\Http\Controllers;

use App\Models\Warehouse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class WarehouseController extends Controller
{
    public function index()
    {
        $warehouses = Warehouse::where('user_id', Auth::id())
            ->withSum('inventoryBatches', 'quantity')
            ->latest()
            ->get()
            ->map(function ($w) {
                $w->total_products = (int) $w->inventoryBatches()->count('product_id');
                $w->total_quantity = (int) $w->inventory_batches_sum_quantity;
                unset($w->inventory_batches_sum_quantity);
                return $w;
            });
        return response()->json($warehouses);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string',
            'location' => 'nullable|string',
            'description' => 'nullable|string',
            'is_active' => 'nullable|boolean',
        ]);

        $warehouse = Warehouse::create([
            'user_id' => Auth::id(),
            'name' => $validated['name'],
            'location' => $validated['location'] ?? null,
            'description' => $validated['description'] ?? null,
            'is_active' => $request->boolean('is_active', true),
        ]);

        return response()->json($warehouse, 201);
    }

    public function update(Request $request, $id)
    {
        $warehouse = Warehouse::where('id', $id)->where('user_id', Auth::id())->firstOrFail();

        $validated = $request->validate([
            'name' => 'nullable|string',
            'location' => 'nullable|string',
            'description' => 'nullable|string',
            'is_active' => 'nullable|boolean',
        ]);

        $data = collect($validated)->filter(fn ($v, $k) => $request->has($k))->all();
        if ($request->has('is_active')) {
            $data['is_active'] = $request->boolean('is_active');
        }

        $warehouse->update($data);
        return response()->json($warehouse);
    }

    public function destroy(int $id)
    {
        $warehouse = Warehouse::where('id', $id)->where('user_id', Auth::id())->firstOrFail();

        $warehouse->inventoryBatches()->update(['warehouse_id' => null]);
        $warehouse->delete();
        return response()->json(['message' => 'Warehouse deleted']);
    }
}
