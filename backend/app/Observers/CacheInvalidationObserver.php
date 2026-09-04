<?php

namespace App\Observers;

use App\Models\InventoryBatch;
use App\Models\MarketplaceListing;
use App\Models\Product;
use App\Support\AppCache;

/**
 * Bumps cache version groups whenever inventory / listing data changes,
 * no matter which controller or import path made the change.
 */
class CacheInvalidationObserver
{
    public function created($model): void
    {
        $this->flushFor($model);
    }

    public function updated($model): void
    {
        $this->flushFor($model);
    }

    public function deleted($model): void
    {
        $this->flushFor($model);
    }

    protected function flushFor($model): void
    {
        if ($model instanceof Product) {
            AppCache::bump('products', 'marketplace');
        } elseif ($model instanceof InventoryBatch) {
            AppCache::bump('products');
        } elseif ($model instanceof MarketplaceListing) {
            AppCache::bump('marketplace');
        }
    }
}
