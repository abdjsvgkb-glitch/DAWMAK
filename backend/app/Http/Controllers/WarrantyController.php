<?php

namespace App\Http\Controllers;

use App\Models\Warranty;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class WarrantyController extends Controller
{
    public function index()
    {
        $warranties = Warranty::with('product')
            ->whereHas('product', function ($query) {
                $query->where('user_id', Auth::id());
            })
            ->latest()->get();
        return response()->json($warranties);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'duration_months' => 'required|integer|min:1',
            'terms' => 'nullable|string',
        ]);

        $product = \App\Models\Product::findOrFail($validated['product_id']);
        if ($product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $warranty = Warranty::create($validated);
        return response()->json($warranty, 201);
    }

    public function update(Request $request, $id)
    {
        $warranty = Warranty::findOrFail($id);

        if ($warranty->product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'duration_months' => 'nullable|integer|min:1',
            'terms' => 'nullable|string',
        ]);

        $warranty->update($validated);
        return response()->json($warranty);
    }

    public function destroy(int $id)
    {
        $warranty = Warranty::findOrFail($id);

        if ($warranty->product->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $warranty->delete();
        return response()->json(['message' => 'Warranty deleted']);
    }
}
