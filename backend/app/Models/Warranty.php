<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Warranty extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'duration_months',
        'terms',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }
}
