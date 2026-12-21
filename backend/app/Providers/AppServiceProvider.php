<?php

namespace App\Providers;

use App\Models\Product;
use App\Models\InventoryBatch;
use App\Models\MarketplaceListing;
use App\Observers\CacheInvalidationObserver;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        RateLimiter::for('login', function (Request $request) {
            $email = mb_strtolower(trim((string) $request->input('email')));
            $ip = (string) $request->ip();

            return [
                Limit::perMinute(10)->by('account:' . hash('sha256', $email . '|' . $ip)),
                Limit::perMinute(60)->by('ip:' . hash('sha256', $ip)),
            ];
        });

        Product::observe(CacheInvalidationObserver::class);
        InventoryBatch::observe(CacheInvalidationObserver::class);
        MarketplaceListing::observe(CacheInvalidationObserver::class);
    }
}
