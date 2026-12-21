<?php

use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment('You are amazing!');
})->purpose('Display an inspiring quote');

// Read-only: shows price ranges to tell whether stored values are USD or IQD.
\Illuminate\Support\Facades\Artisan::command('dawmak:price-check', function () {
    foreach (['products' => 'price', 'pharmacy_inventories' => 'retail_price', 'marketplace_listings' => 'marketplace_price'] as $table => $col) {
        $q = \Illuminate\Support\Facades\DB::table($table)->where($col, '>', 0);
        $this->line("$table.$col count=" . (clone $q)->count() . ' avg=' . round((float) (clone $q)->avg($col), 2)
            . ' max=' . (clone $q)->max($col) . ' over_250=' . (clone $q)->where($col, '>=', 250)->count());
    }
});
