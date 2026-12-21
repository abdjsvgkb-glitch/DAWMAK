<?php

namespace App\Models;

use App\Observers\CacheInvalidationObserver;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Attributes\ObservedBy;

#[ObservedBy(CacheInvalidationObserver::class)]
class MarketplaceListing extends Model
{
    protected $fillable = [
        'makhkhir_id',
        'product_id',
        'marketplace_price',
        'quantity_for_sale',
        'bonus_quantity',
        'discount_percent',
        'description',
    ];

    protected $casts = [
        'marketplace_price' => 'float',
        'discount_percent' => 'float',
    ];

    public function makhkhir(): BelongsTo
    {
        return $this->belongsTo(User::class, 'makhkhir_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
