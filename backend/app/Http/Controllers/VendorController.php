<?php

namespace App\Http\Controllers;

use App\Models\Rating;
use App\Models\User;
use App\Support\AppCache;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class VendorController extends Controller
{
    /**
     * Average rating + review count per drug store, combining both rating
     * paths: direct order-based ratings (drug_store_id) and legacy
     * listing-based ratings (joined through the listing's owner).
     */
    private function ratingSummaries()
    {
        return DB::table('ratings')
            ->leftJoin('marketplace_listings', 'ratings.listing_id', '=', 'marketplace_listings.id')
            ->selectRaw('COALESCE(ratings.drug_store_id, marketplace_listings.makhkhir_id) as vendor_id')
            ->selectRaw('AVG(ratings.rating) as avg_rating')
            ->selectRaw('COUNT(*) as ratings_count')
            ->whereRaw('COALESCE(ratings.drug_store_id, marketplace_listings.makhkhir_id) IS NOT NULL')
            ->groupBy('vendor_id')
            ->get()
            ->keyBy('vendor_id');
    }

    private function withRatings($vendors)
    {
        $summaries = $this->ratingSummaries();

        return $vendors->map(function ($vendor) use ($summaries) {
            $summary = $summaries->get($vendor->id);
            $vendor->average_rating = $summary ? round((float) $summary->avg_rating, 1) : null;
            $vendor->ratings_count = $summary ? (int) $summary->ratings_count : 0;
            // "موثوق" مبني على بيانات حقيقية فقط: عدد تقييمات كافي + متوسط
            // عالي - ما فيه عمود "trusted" يدوي بقاعدة البيانات حالياً.
            $vendor->is_trusted = $vendor->ratings_count >= 3 && $vendor->average_rating >= 4.5;
            $vendor->has_active_offers = ($vendor->offers_count ?? 0) > 0;
            return $vendor;
        });
    }

    public function index()
    {
        $vendors = AppCache::rememberVersioned('marketplace', 'vendors', 60, function () {
            return User::where('role', 'drug_store')
                ->select('id', 'name', 'email', 'store_name', 'store_color', 'min_order_amount', 'store_banner_url')
                ->withCount(['marketplaceListings as active_products_count' => function ($query) {
                    $query->where('quantity_for_sale', '>', 0);
                }])
                ->withCount(['marketplaceListings as offers_count' => function ($query) {
                    $query->where('quantity_for_sale', '>', 0)
                        ->where(function ($q) {
                            $q->where('discount_percent', '>', 0)->orWhere('bonus_quantity', '>', 0);
                        });
                }])
                ->get()
                ->filter(function ($vendor) {
                    return $vendor->active_products_count > 0;
                })
                ->values();
        });

        return response()->json($this->withRatings($vendors));
    }

    public function show($id)
    {
        $vendor = User::where('role', 'drug_store')
            ->select('id', 'name', 'email', 'store_name', 'store_color', 'min_order_amount', 'store_banner_url')
            ->withCount(['marketplaceListings as active_products_count' => function($query) {
                $query->where('quantity_for_sale', '>', 0);
            }])
            ->withCount(['marketplaceListings as offers_count' => function ($query) {
                $query->where('quantity_for_sale', '>', 0)
                    ->where(function ($q) {
                        $q->where('discount_percent', '>', 0)->orWhere('bonus_quantity', '>', 0);
                    });
            }])
            ->findOrFail($id);

        $summary = $this->ratingSummaries()->get($vendor->id);
        $vendor->average_rating = $summary ? round((float) $summary->avg_rating, 1) : null;
        $vendor->ratings_count = $summary ? (int) $summary->ratings_count : 0;
        $vendor->is_trusted = $vendor->ratings_count >= 3 && $vendor->average_rating >= 4.5;
        $vendor->has_active_offers = ($vendor->offers_count ?? 0) > 0;

        return response()->json($vendor);
    }

    public function getProducts($id)
    {
        $vendor = User::where('role', 'drug_store')->findOrFail($id);

        $listings = $vendor->marketplaceListings()
            ->where('quantity_for_sale', '>', 0)
            ->with('product')
            ->get();

        $formattedListings = $listings->map(function($listing) {
            return [
                'id' => $listing->id,
                'product' => $listing->product,
                'marketplace_price' => (float)$listing->marketplace_price,
                'formatted_price' => '$' . number_format($listing->marketplace_price, 2),
                'quantity_for_sale' => $listing->quantity_for_sale,
                'bonus_quantity' => $listing->bonus_quantity,
                'description' => $listing->description,
            ];
        });

        return response()->json([
            'vendor' => $vendor,
            'listings' => $formattedListings
        ]);
    }
}
