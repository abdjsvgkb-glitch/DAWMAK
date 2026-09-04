<?php

namespace App\Providers;

use App\Models\Product;
use App\Models\InventoryBatch;
use App\Models\MarketplaceListing;
use App\Observers\CacheInvalidationObserver;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Product::observe(CacheInvalidationObserver::class);
        InventoryBatch::observe(CacheInvalidationObserver::class);
        MarketplaceListing::observe(CacheInvalidationObserver::class);
    }
}
