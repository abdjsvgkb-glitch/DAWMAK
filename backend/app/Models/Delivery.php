<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Delivery extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'driver_id',
        'driver_name',
        'driver_phone',
        'status',
        'assigned_at',
        'accepted_at',
        'received_at',
        'delivered_at',
        'delivery_notes',
        'location_lat',
        'location_lng',
        'location_updated_at',
        'pharmacy_name',
        'pharmacy_address',
    ];

    protected $casts = [
        'assigned_at' => 'datetime',
        'accepted_at' => 'datetime',
        'received_at' => 'datetime',
        'delivered_at' => 'datetime',
        'location_lat' => 'float',
        'location_lng' => 'float',
    ];

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function driver()
    {
        return $this->belongsTo(User::class, 'driver_id');
    }
}
