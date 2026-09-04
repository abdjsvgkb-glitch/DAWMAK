<?php

namespace App\Http\Controllers;

use App\Models\BonusOffer;
use App\Models\Product;
use App\Services\BonusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class BonusController extends Controller
{
    protected $bonusService;

    public function __construct(?BonusService $bonusService = null)
    {
        $this->bonusService = $bonusService ?? app(BonusService::class);
    }

    /**
     * List bonus offers owned by the current user's store, enriched with the
     * product and the effective (fallback) rule so the UI can always display
     * a usable "buy X get Y" even when no dedicated offer exists.
     */
    public function index(Request $request)
    {
        $userId = Auth::id();

        $offers = BonusOffer::with('product:id,name,price,quantity,bonus_threshold,bonus_quantity')
            ->where('user_id', $userId)
            ->orderBy('id', 'desc')
            ->get();

        $offers->each(function ($offer) {
            $offer->append('rule_label');
        });

        return response()->json($offers);
    }

    /**
     * List products that belong to the store, with their current effective
     * bonus rule, so the BonusEngine can create offers for any product.
     */
    public function products(Request $request)
    {
        $search = trim((string) $request->input('search', ''));

        $query = Product::where('user_id', Auth::id())
            ->where(function ($q) use ($search) {
                if ($search !== '') {
                    $q->where('name', 'like', "%{$search}%")
                        ->orWhere('scientific_name', 'like', "%{$search}%")
                        ->orWhere('barcode', 'like', "%{$search}%");
                }
            })
            ->with(['bonusOffers' => fn ($q) => $q->orderBy('id', 'desc')]);

        $products = $query->orderBy('name')->limit(200)->get();

        return response()->json($products->map(function ($product) {
            $activeOffer = $product->bonusOffers->firstWhere('is_active', true);
            return [
                'id' => $product->id,
                'name' => $product->name,
                'scientific_name' => $product->scientific_name,
                'barcode' => $product->barcode,
                'price' => $product->price,
                'quantity' => $product->quantity,
                'bonus_threshold' => $product->bonus_threshold,
                'bonus_quantity' => $product->bonus_quantity,
                'has_active_offer' => (bool) $activeOffer,
                'bonus_offers' => $product->bonusOffers->map(fn ($o) => [
                    'id' => $o->id,
                    'name' => $o->name,
                    'buy_quantity' => $o->buy_quantity,
                    'get_quantity' => $o->get_quantity,
                    'is_active' => $o->is_active,
                    'starts_at' => $o->starts_at?->toDateString(),
                    'ends_at' => $o->ends_at?->toDateString(),
                ]),
            ];
        }));
    }

    public function store(Request $request)
    {
        $request->validate([
            'product_id' => 'required|exists:products,id',
            'name' => 'nullable|string|max:255',
            'buy_quantity' => 'required|integer|min:1',
            'get_quantity' => 'required|integer|min:1',
            'is_active' => 'nullable|boolean',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date|after_or_equal:starts_at',
        ]);

        $product = Product::where('id', $request->product_id)->where('user_id', Auth::id())->first();
        if (!$product) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $offer = BonusOffer::create([
            'user_id' => Auth::id(),
            'product_id' => $product->id,
            'name' => $request->name,
            'buy_quantity' => $request->buy_quantity,
            'get_quantity' => $request->get_quantity,
            'is_active' => $request->boolean('is_active', true),
            'starts_at' => $request->starts_at,
            'ends_at' => $request->ends_at,
        ]);

        return response()->json($offer->load('product:id,name'), 201);
    }

    public function update(Request $request, int $id)
    {
        $offer = BonusOffer::where('id', $id)->where('user_id', Auth::id())->first();
        if (!$offer) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'name' => 'nullable|string|max:255',
            'buy_quantity' => 'nullable|integer|min:1',
            'get_quantity' => 'nullable|integer|min:1',
            'is_active' => 'nullable|boolean',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date|after_or_equal:starts_at',
        ]);

        $offer->update($validated);

        return response()->json($offer->load('product:id,name'));
    }

    public function destroy(int $id)
    {
        $offer = BonusOffer::where('id', $id)->where('user_id', Auth::id())->first();
        if (!$offer) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $offer->delete();
        return response()->json(['message' => 'Bonus offer deleted']);
    }

    /**
     * Toggle a bonus offer active/inactive (activate or deactivate).
     */
    public function toggle(Request $request, int $id)
    {
        $offer = BonusOffer::where('id', $id)->where('user_id', Auth::id())->first();
        if (!$offer) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $offer->update(['is_active' => !$offer->is_active]);

        return response()->json($offer->load('product:id,name'));
    }

    /**
     * Activate / deactivate explicitly from the request body.
     */
    public function setActive(Request $request, int $id)
    {
        $request->validate(['is_active' => 'required|boolean']);
        $offer = BonusOffer::where('id', $id)->where('user_id', Auth::id())->first();
        if (!$offer) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $offer->update(['is_active' => $request->boolean('is_active')]);

        return response()->json($offer->load('product:id,name'));
    }

    /**
     * Audit/history of bonus redemptions for the store's products.
     */
    public function history(Request $request)
    {
        $userId = Auth::id();
        $limit = min((int) $request->input('limit', 100), 500);

        $redemptions = \App\Models\BonusRedemption::with(['product:id,name', 'order:id,customer_name,total_amount', 'bonusOffer:id,name'])
            ->where('user_id', $userId)
            ->orderBy('id', 'desc')
            ->limit($limit)
            ->get();

        return response()->json($redemptions);
    }
}
