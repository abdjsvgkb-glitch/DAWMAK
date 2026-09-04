<?php

namespace App\Services;

use App\Models\Product;
use App\Models\OrderItem;
use Illuminate\Support\Facades\DB;

class DemandForecastingService
{
    public function getDailyVelocity($productId, $days = 30)
    {
        $totalSold = OrderItem::where('product_id', $productId)
            ->whereHas('order', function ($q) use ($days) {
                $q->where('created_at', '>=', now()->subDays($days));
            })
            ->sum('quantity');

        return $totalSold / max($days, 1);
    }

    public function getCriticalShortages(?int $userId = null)
    {
        $query = Product::with(['inventoryBatches' => function ($q) {
            $q->where('quantity', '>', 0);
        }]);

        if ($userId) {
            $query->where('user_id', $userId);
        }

        $products = $query->get();

        $criticalItems = [];

        foreach ($products as $product) {
            $totalStock = $product->inventoryBatches->sum('quantity');
            $dailyVelocity = $this->getDailyVelocity($product->id);

            if ($dailyVelocity > 0) {
                $daysLeft = $totalStock / $dailyVelocity;

                if ($daysLeft < 5) {
                    $criticalItems[] = [
                        'product' => $product,
                        'total_stock' => $totalStock,
                        'daily_velocity' => round($dailyVelocity, 2),
                        'days_left' => round($daysLeft, 1)
                    ];
                }
            }
        }

        return collect($criticalItems)->sortBy('days_left');
    }
}
