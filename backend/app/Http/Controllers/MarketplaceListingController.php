<?php

namespace App\Http\Controllers;

use App\Models\MarketplaceListing;
use App\Support\AppCache;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class MarketplaceListingController extends Controller
{
    public function index(Request $request)
    {
        $vendorId = $request->input('vendor_id');
        $search = trim((string) $request->input('search', ''));
        $priceMin = $request->input('price_min');
        $priceMax = $request->input('price_max');

        // Only the hot unfiltered browse queries are cached; filtered
        // searches stay uncached so results are always exact.
        if ($vendorId !== null && $search === '' && $priceMin === null && $priceMax === null) {
            $listings = AppCache::rememberVersioned(
                'marketplace',
                "vendor.{$vendorId}",
                60,
                fn () => MarketplaceListing::with(['makhkhir', 'product'])
                    ->where('makhkhir_id', (int) $vendorId)
                    ->where('quantity_for_sale', '>', 0)
                    ->latest()
                    ->get()
            );

            return response()->json($listings);
        }

        if ($vendorId === null && $search === '' && $priceMin === null && $priceMax === null) {
            $listings = AppCache::rememberVersioned(
                'marketplace',
                'index.all',
                60,
                fn () => MarketplaceListing::with(['makhkhir', 'product'])
                    ->where('quantity_for_sale', '>', 0)
                    ->latest()
                    ->limit(500)
                    ->get()
            );

            return response()->json($listings);
        }

        $query = MarketplaceListing::with(['makhkhir', 'product']);

        if ($request->has('vendor_id')) {
            $query->where('makhkhir_id', $request->vendor_id);
        }

        if ($search !== '') {
            $query->whereHas('product', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('scientific_name', 'like', "%{$search}%");
            });
        }

        if ($request->has('price_min')) {
            $query->where('marketplace_price', '>=', $request->price_min);
        }
        if ($request->has('price_max')) {
            $query->where('marketplace_price', '<=', $request->price_max);
        }

        $query->where('quantity_for_sale', '>', 0);

        $listings = $query->latest()->get();
        return response()->json($listings);
    }

    public function myListings()
    {
        $listings = MarketplaceListing::where('makhkhir_id', Auth::id())
            ->with('product')
            ->latest()
            ->get();
        return response()->json($listings);
    }

    public function offers()
    {
        $listings = AppCache::rememberVersioned(
            'marketplace',
            'offers',
            60,
            fn () => MarketplaceListing::with(['makhkhir', 'product'])
                ->where('quantity_for_sale', '>', 0)
                ->where(function ($q) {
                    $q->where('discount_percent', '>', 0)
                        ->orWhere('bonus_quantity', '>', 0);
                })
                ->latest()
                ->get()
        );

        return response()->json($listings);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'marketplace_price' => 'required|numeric|min:0',
            'quantity_for_sale' => 'required|integer|min:1',
            'bonus_quantity' => 'nullable|integer|min:0',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'description' => 'nullable|string',
        ]);

        $exists = MarketplaceListing::where('makhkhir_id', Auth::id())
            ->where('product_id', $validated['product_id'])
            ->where('quantity_for_sale', '>', 0)
            ->exists();

        if ($exists) {
            return response()->json([
                'message' => 'هذا المنتج معروض بالفعل في متجرك. يمكنك تعديل العرض الموجود بدلاً من إضافة عرض مكرر.'
            ], 422);
        }

        $listing = MarketplaceListing::create([
            'makhkhir_id' => Auth::id(),
            ...$validated
        ]);

        $listing->load(['product', 'makhkhir']);
        return response()->json($listing, 201);
    }

    public function update(Request $request, $id)
    {
        $listing = MarketplaceListing::findOrFail($id);

        if ($listing->makhkhir_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'marketplace_price' => 'nullable|numeric|min:0',
            'quantity_for_sale' => 'nullable|integer|min:0',
            'bonus_quantity' => 'nullable|integer|min:0',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'description' => 'nullable|string',
        ]);

        $listing->update($validated);
        $listing->load(['product', 'makhkhir']);
        return response()->json($listing);
    }

    public function destroy($id)
    {
        $listing = MarketplaceListing::findOrFail($id);

        if ($listing->makhkhir_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $listing->delete();
        return response()->json(['message' => 'Listing deleted']);
    }
}
