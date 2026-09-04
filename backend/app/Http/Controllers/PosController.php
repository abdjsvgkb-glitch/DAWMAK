<?php

namespace App\Http\Controllers;

use App\Models\Product;
use App\Models\InventoryBatch;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class PosController extends Controller
{
    public function scanBarcode(Request $request)
    {
        $request->validate([
            'barcode' => 'required|string',
        ]);

        $user = Auth::user();
        $userIds = [$user->id];

        if ($user->role === 'cashier' && $user->parent_id) {
            $userIds[] = $user->parent_id;
        }

        if ($user->role === 'admin') {
            $userIds = null;
        }

        $scopeQuery = function ($q) use ($userIds) {
            if ($userIds !== null) {
                $q->whereIn('user_id', $userIds);
            }
        };

        // First check inventory batches
        $batch = InventoryBatch::with('product')
            ->whereHas('product', $scopeQuery)
            ->where('barcode', $request->barcode)
            ->where('quantity', '>', 0)
            ->orderBy('expiry_date', 'asc')
            ->first();

        if (!$batch) {
            // Then check products table
            $product = Product::where('barcode', $request->barcode);
            if ($userIds !== null) {
                $product->whereIn('user_id', $userIds);
            }
            $product = $product->first();

            if (!$product) {
                return response()->json([
                    'success' => false,
                    'message' => 'Product not found'
                ], 404);
            }

            // Find the first available batch for this product
            $batch = InventoryBatch::with('product')
                ->where('product_id', $product->id)
                ->where('quantity', '>', 0)
                ->orderBy('expiry_date', 'asc')
                ->first();

            if (!$batch) {
                return response()->json([
                    'success' => false,
                    'message' => 'Product not found'
                ], 404);
            }
        }

        return response()->json([
            'success' => true,
            'product' => $batch->product,
            'batch' => $batch
        ]);
    }
}
