<?php

namespace App\Models;

use App\Observers\CacheInvalidationObserver;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Attributes\ObservedBy;

#[ObservedBy(CacheInvalidationObserver::class)]
class Product extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'master_product_id',
        'name',
        'scientific_name',
        'price',
        'quantity',
        'min_stock_threshold',
        'expiry_date',
        'bonus_quantity',
        'bonus_threshold',
        'barcode',
        'image_path',
    ];

    protected $casts = [
        'price' => 'float',
        'quantity' => 'integer',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function masterProduct()
    {
        return $this->belongsTo(DrugMasterProduct::class, 'master_product_id');
    }

    public function bonusOffers()
    {
        return $this->hasMany(BonusOffer::class);
    }

    public function orderItems()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function batches()
    {
        return $this->hasMany(InventoryBatch::class);
    }

    public function inventoryBatches()
    {
        return $this->hasMany(InventoryBatch::class);
    }

    public function units()
    {
        return $this->hasMany(ProductUnit::class);
    }

    public function getExpiryStatusAttribute()
    {
        if (!$this->expiry_date) {
            return null;
        }

        $now = \Carbon\Carbon::now();
        $expiry = \Carbon\Carbon::parse($this->expiry_date);
        $diffMonths = $now->diffInMonths($expiry, false);

        if ($diffMonths <= 0) {
            return 'expired';
        } elseif ($diffMonths <= 3) {
            return 'critical';
        } elseif ($diffMonths <= 6) {
            return 'warning';
        } else {
            return 'good';
        }
    }

    public function getImageUrlAttribute()
    {
        if ($this->image_path) {
            return \Storage::url($this->image_path);
        }
        return null;
    }

    protected $appends = ['image_url'];
}
