<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PharmacyInventory extends Model
{
    protected $fillable = [
        'pharmacy_id',
        'product_id',
        'order_id',
        'listing_id',
        'warehouse_id',
        'batch_number',
        'expiry_date',
        'stock_quantity',
        'cost_price',
        'retail_price',
        'minimum_stock_threshold',
        'discount_percent',
        'is_bonus_stock',
    ];

    protected $casts = [
        'expiry_date' => 'date',
        'cost_price' => 'float',
        'retail_price' => 'float',
        'discount_percent' => 'float',
        'stock_quantity' => 'integer',
        'is_bonus_stock' => 'boolean',
    ];

    public function pharmacy()
    {
        return $this->belongsTo(User::class, 'pharmacy_id');
    }

    public function product()
    {
        return $this->belongsTo(Product::class);
    }

    public function warehouse()
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function listing()
    {
        return $this->belongsTo(MarketplaceListing::class, 'listing_id');
    }
}
