<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProductUnit extends Model
{
    protected $fillable = [
        'product_id',
        'name',
        'multiplier',
        'is_default',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }
}
