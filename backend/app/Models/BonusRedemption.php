<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class BonusRedemption extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'order_id',
        'order_item_id',
        'product_id',
        'bonus_offer_id',
        'purchased_quantity',
        'bonus_quantity',
        'status',
        'source',
        'note',
        'created_by',
    ];

    protected $casts = [
        'purchased_quantity' => 'integer',
        'bonus_quantity' => 'integer',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function orderItem()
    {
        return $this->belongsTo(OrderItem::class);
    }

    public function product()
    {
        return $this->belongsTo(Product::class);
    }

    public function bonusOffer()
    {
        return $this->belongsTo(BonusOffer::class);
    }

    public function scopeReserved($query)
    {
        return $query->where('status', 'reserved');
    }
}
