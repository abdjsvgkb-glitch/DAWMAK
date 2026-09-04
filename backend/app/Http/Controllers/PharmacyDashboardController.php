<?php

namespace App\Http\Controllers;

use App\Models\Client;
use App\Models\MarketplaceListing;
use App\Models\Order;
use App\Models\PharmacyInventory;
use Illuminate\Support\Facades\Auth;

class PharmacyDashboardController extends Controller
{
    /**
     * Home dashboard summary for a pharmacy account - every number here is
     * computed from real data already in the system, nothing invented.
     */
    public function summary()
    {
        $userId = Auth::id();
        $today = now()->startOfDay();

        // POS sales this Pharmacy made itself (checkout() creates an Order
        // where pharmacy_id === drug_store_id === the pharmacy's own id -
        // that's what distinguishes a direct POS sale from a B2B purchase
        // order placed with an external drug store).
        $salesToday = Order::where('pharmacy_id', $userId)
            ->where('drug_store_id', $userId)
            ->where('status', 'completed')
            ->where('created_at', '>=', $today);

        $salesTodayTotal = (clone $salesToday)->sum('total_amount');
        $salesTodayCount = (clone $salesToday)->count();

        // B2B purchase orders placed with an actual external drug store.
        $openOrders = Order::where('pharmacy_id', $userId)
            ->where('drug_store_id', '!=', $userId)
            ->whereNotIn('status', ['completed', 'rejected', 'returned'])
            ->count();

        $ordersInDelivery = Order::where('pharmacy_id', $userId)
            ->whereHas('delivery', function ($q) {
                $q->whereIn('status', ['assigned', 'accepted', 'received']);
            })
            ->count();

        $lowStockCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
            ->where('stock_quantity', '>', 0)
            ->count();

        $outOfStockCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->where('stock_quantity', '<=', 0)
            ->count();

        $debtsDue = Client::where('user_id', $userId)->sum('current_debt');

        $newOffersCount = MarketplaceListing::where('quantity_for_sale', '>', 0)
            ->where(function ($q) {
                $q->where('discount_percent', '>', 0)->orWhere('bonus_quantity', '>', 0);
            })
            ->where('created_at', '>=', now()->subDays(7))
            ->count();

        return response()->json([
            'sales_today_total' => round((float) $salesTodayTotal, 2),
            'sales_today_count' => $salesTodayCount,
            'open_orders' => $openOrders,
            'orders_in_delivery' => $ordersInDelivery,
            'low_stock_count' => $lowStockCount,
            'out_of_stock_count' => $outOfStockCount,
            'debts_due' => round((float) $debtsDue, 2),
            'new_offers_count' => $newOffersCount,
        ]);
    }
}
