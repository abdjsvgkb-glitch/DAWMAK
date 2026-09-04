<?php

namespace App\Models;

use App\Observers\CacheInvalidationObserver;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Attributes\ObservedBy;

#[ObservedBy(CacheInvalidationObserver::class)]
class InventoryBatch extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'warehouse_id',
        'batch_number',
        'barcode',
        'quantity',
        'expiry_date',
    ];

    protected $casts = [
        'expiry_date' => 'date:Y-m-d',
    ];

    protected $appends = ['expiry_status'];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }

    public function warehouse()
    {
        return $this->belongsTo(Warehouse::class);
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
}
