<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    use HasFactory;

    protected $fillable = [
        'pharmacy_id',
        'drug_store_id',
        'client_id',
        'customer_name',
        'customer_phone',
        'customer_location',
        'customer_coords',
        'total_amount',
        'discount_percent',
        'status',
        'supplier_note',
        'preparer_id',
        'supplier_id',
        'cashier_id',
        'payment_method',
        'amount_paid',
        'due_amount',
        'change_due',
        'delivery_method',
        'supplier_started_at',
        'supplier_completed_at',
    ];

    protected $casts = [
        'total_amount' => 'float',
        'discount_percent' => 'float',
        'supplier_started_at' => 'datetime',
        'supplier_completed_at' => 'datetime',
        'amount_paid' => 'float',
        'due_amount' => 'float',
        'change_due' => 'float',
    ];

    public function pharmacy()
    {
        return $this->belongsTo(User::class, 'pharmacy_id');
    }

    public function drugStore()
    {
        return $this->belongsTo(User::class, 'drug_store_id');
    }

    public function client()
    {
        return $this->belongsTo(Client::class, 'client_id');
    }

    public function orderItems()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function preparer()
    {
        return $this->belongsTo(Preparer::class);
    }

    public function supplier()
    {
        return $this->belongsTo(User::class, 'supplier_id');
    }

    public function cashier()
    {
        return $this->belongsTo(User::class, 'cashier_id');
    }

    public function events()
    {
        return $this->hasMany(OrderEvent::class);
    }

    public function delivery()
    {
        return $this->hasOne(Delivery::class);
    }

    public function deliveries()
    {
        return $this->hasMany(Delivery::class);
    }
}
