<?php

namespace App\Http\Controllers;

use App\Models\Product;
use App\Models\ProductUnit;
use Illuminate\Http\Request;

class ProductUnitController extends Controller
{
    public function index(Request $request, $productId)
    {
        $product = Product::where('user_id', $request->user()->id)->findOrFail($productId);
        return response()->json($product->units()->orderBy('is_default', 'desc')->orderBy('id')->get());
    }

    public function store(Request $request, $productId)
    {
        $product = Product::where('user_id', $request->user()->id)->findOrFail($productId);

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'multiplier' => 'required|numeric|min:0.0001',
            'is_default' => 'nullable|boolean',
        ]);

        $unit = $product->units()->create([
            'name' => $validated['name'],
            'multiplier' => $validated['multiplier'],
            'is_default' => $request->boolean('is_default', false),
        ]);

        if ($unit->is_default) {
            $product->units()->where('id', '!=', $unit->id)->update(['is_default' => false]);
        }

        return response()->json($unit, 201);
    }

    public function update(Request $request, $productId, $unitId)
    {
        $product = Product::where('user_id', $request->user()->id)->findOrFail($productId);
        $unit = $product->units()->findOrFail($unitId);

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'multiplier' => 'sometimes|numeric|min:0.0001',
            'is_default' => 'sometimes|boolean',
        ]);

        $unit->update($validated);

        if (array_key_exists('is_default', $validated) && $validated['is_default']) {
            $product->units()->where('id', '!=', $unit->id)->update(['is_default' => false]);
        }

        return response()->json($unit);
    }

    public function destroy(Request $request, $productId, $unitId)
    {
        $product = Product::where('user_id', $request->user()->id)->findOrFail($productId);
        $unit = $product->units()->findOrFail($unitId);

        if ($unit->is_default) {
            return response()->json(['message' => 'لا يمكن حذف الوحدة الافتراضية.'], 422);
        }

        $unit->delete();

        return response()->json(['message' => 'تم حذف الوحدة.']);
    }
}
