<?php

namespace App\Http\Controllers;

use App\Models\MarketplaceListing;
use App\Models\Order;
use App\Models\Rating;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

class RatingController extends Controller
{
    public function index()
    {
        $ratings = Rating::where('user_id', Auth::id())
            ->with(['listing:id,product_id', 'order:id,drug_store_id', 'drugStore:id,name,store_name'])
            ->orderBy('updated_at', 'desc')
            ->get();

        return response()->json($ratings);
    }

    /**
     * Ratings for a specific drug store - used to show the aggregate
     * rating/review list on its marketplace/vendor page.
     */
    public function forDrugStore($drugStoreId)
    {
        $ratings = Rating::where('drug_store_id', $drugStoreId)
            ->whereNotNull('review')
            ->with('user:id,name,store_name')
            ->orderBy('created_at', 'desc')
            ->limit(50)
            ->get();

        return response()->json($ratings);
    }

    public function store(Request $request)
    {
        // Two independent ways to submit a rating:
        // 1) Rate a specific marketplace listing/product (legacy behaviour).
        // 2) Rate the drug store directly, tied to one of your own orders,
        //    only once that order has actually been delivered/completed.
        if ($request->filled('order_id')) {
            return $this->storeOrderRating($request);
        }

        return $this->storeListingRating($request);
    }

    private function storeOrderRating(Request $request)
    {
        $request->validate([
            'order_id' => 'required|exists:orders,id',
            'rating' => 'required|integer|min:1|max:5',
            'review' => 'nullable|string|max:1000',
        ]);

        $order = Order::findOrFail($request->order_id);

        if ((int) $order->pharmacy_id !== (int) Auth::id()) {
            throw ValidationException::withMessages([
                'order_id' => 'هذه الطلبية ليست ضمن حسابك.',
            ]);
        }

        if ($order->status !== 'completed') {
            throw ValidationException::withMessages([
                'order_id' => 'لا يمكن تقييم المذخر إلا بعد وصول/إتمام الطلبية.',
            ]);
        }

        if (!$order->drug_store_id) {
            throw ValidationException::withMessages([
                'order_id' => 'لا يوجد مذخر مرتبط بهذه الطلبية.',
            ]);
        }

        $rating = Rating::updateOrCreate(
            [
                'user_id' => Auth::id(),
                'order_id' => $order->id,
            ],
            [
                'drug_store_id' => $order->drug_store_id,
                'rating' => $request->rating,
                'review' => $request->review,
            ]
        );

        return response()->json($rating, 201);
    }

    private function storeListingRating(Request $request)
    {
        $request->validate([
            'listing_id' => 'required|exists:marketplace_listings,id',
            'product_id' => 'required|exists:products,id',
            'rating' => 'required|integer|min:1|max:5',
            'review' => 'nullable|string|max:1000',
        ]);

        $listing = MarketplaceListing::findOrFail($request->listing_id);

        if ((int) $listing->product_id !== (int) $request->product_id) {
            throw ValidationException::withMessages([
                'product_id' => 'المنتج لا يطابق هذا العرض.',
            ]);
        }

        if ((int) $listing->makhkhir_id === (int) Auth::id()) {
            throw ValidationException::withMessages([
                'listing_id' => 'لا يمكنك تقييم عرضك الخاص.',
            ]);
        }

        $rating = Rating::updateOrCreate(
            [
                'user_id' => Auth::id(),
                'listing_id' => $request->listing_id,
            ],
            [
                'drug_store_id' => $listing->makhkhir_id,
                'product_id' => $request->product_id,
                'rating' => $request->rating,
                'review' => $request->review,
            ]
        );

        return response()->json($rating, 201);
    }
}

