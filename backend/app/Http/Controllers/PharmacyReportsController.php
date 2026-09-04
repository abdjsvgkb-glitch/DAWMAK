<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PharmacyInventory;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class PharmacyReportsController extends Controller
{
    public function sales(Request $request)
    {
        $period = $request->input('period', 'month'); // today | week | month | all

        $query = Order::with('orderItems.product')
            ->where('pharmacy_id', Auth::id())
            ->where('status', 'completed');

        if ($period === 'today') {
            $query->whereDate('created_at', now()->toDateString());
        } elseif ($period === 'week') {
            $query->whereBetween('created_at', [now()->startOfWeek(), now()->endOfWeek()]);
        } elseif ($period === 'month') {
            $query->whereBetween('created_at', [now()->startOfMonth(), now()->endOfMonth()]);
        }

        $orders = $query->get();

        $totalRevenue = $orders->sum('total_amount');
        $totalOrders = $orders->count();

        $productSales = [];
        foreach ($orders as $order) {
            foreach ($order->orderItems as $item) {
                $productName = $item->product?->name ?? 'منتج محذوف';
                $productSales[$productName] = [
                    'name' => $productName,
                    'quantity' => ($productSales[$productName]['quantity'] ?? 0) + $item->quantity,
                    'revenue' => ($productSales[$productName]['revenue'] ?? 0) + ($item->price * $item->quantity),
                ];
            }
        }

        $topProducts = collect($productSales)->sortByDesc('quantity')->take(10)->values();

        $dailySales = $orders
            ->groupBy(fn ($o) => $o->created_at->format('Y-m-d'))
            ->map(fn ($group) => [
                'date' => $group->first()->created_at->format('Y-m-d'),
                'revenue' => $group->sum('total_amount'),
                'orders' => $group->count(),
            ])
            ->values();

        return response()->json([
            'total_revenue' => round($totalRevenue, 2),
            'total_orders' => $totalOrders,
            'top_products' => $topProducts,
            'daily_sales' => $dailySales,
        ]);
    }

    public function inventory(Request $request)
    {
        $userId = Auth::id();

        $totalItems = PharmacyInventory::where('pharmacy_id', $userId)->sum('stock_quantity');
        $totalProducts = PharmacyInventory::where('pharmacy_id', $userId)->where('stock_quantity', '>', 0)->count();
        $lowStockCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
            ->count();
        $expiringCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->whereNotNull('expiry_date')
            ->where('expiry_date', '<=', now()->addMonths(3))
            ->count();

        $expiringItems = PharmacyInventory::with('product')
            ->where('pharmacy_id', $userId)
            ->whereNotNull('expiry_date')
            ->where('expiry_date', '<=', now()->addMonths(3))
            ->orderBy('expiry_date', 'asc')
            ->limit(10)
            ->get()
            ->map(fn ($item) => [
                'product_name' => $item->product?->name ?? 'منتج',
                'batch_number' => $item->batch_number,
                'expiry_date' => $item->expiry_date?->format('Y-m-d'),
                'stock_quantity' => $item->stock_quantity,
            ]);

        $lowStockItems = PharmacyInventory::with('product')
            ->where('pharmacy_id', $userId)
            ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
            ->orderBy('stock_quantity', 'asc')
            ->limit(10)
            ->get()
            ->map(fn ($item) => [
                'product_name' => $item->product?->name ?? 'منتج',
                'stock_quantity' => $item->stock_quantity,
                'threshold' => $item->minimum_stock_threshold,
            ]);

        return response()->json([
            'total_items' => $totalItems,
            'total_products' => $totalProducts,
            'low_stock_count' => $lowStockCount,
            'expiring_count' => $expiringCount,
            'expiring_items' => $expiringItems,
            'low_stock_items' => $lowStockItems,
        ]);
    }
}
