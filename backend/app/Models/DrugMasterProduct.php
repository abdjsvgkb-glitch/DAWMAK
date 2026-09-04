<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class DrugMasterProduct extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'scientific_name',
        'barcode',
        'strength',
        'dosage_form',
        'manufacturer',
        'category',
        'route',
        'unit',
        'reference_price',
        'traits',
        'is_active',
        'created_by_user_id',
    ];

    protected $casts = [
        'traits' => 'array',
        'reference_price' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    public function products()
    {
        return $this->hasMany(Product::class, 'master_product_id');
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }
}
