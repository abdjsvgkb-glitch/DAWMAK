<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SmartScanItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'smart_scan_id',
        'name',
        'scientific_name',
        'barcode',
        'strength',
        'dosage_form',
        'manufacturer',
        'category',
        'quantity',
        'price',
        'retail_price',
        'batch_number',
        'expiry_date',
        'confidence',
        'is_uncertain',
        'possible_values',
        'source',
        'matched_master_id',
        'matched_product_id',
        'match_source',
        'is_confirmed',
        'note',
    ];

    protected $casts = [
        'confidence'    => 'decimal:2',
        'price'         => 'decimal:2',
        'retail_price'  => 'decimal:2',
        'possible_values' => 'array',
        'is_uncertain'  => 'boolean',
        'is_confirmed'  => 'boolean',
        'expiry_date'   => 'date',
        'quantity'      => 'integer',
    ];

    // ─── Relationships ─────────────────────────────────────────────────

    public function scan()
    {
        return $this->belongsTo(SmartScan::class, 'smart_scan_id');
    }

    public function matchedMaster()
    {
        return $this->belongsTo(DrugMasterProduct::class, 'matched_master_id');
    }

    public function matchedProduct()
    {
        return $this->belongsTo(Product::class, 'matched_product_id');
    }

    // ─── Helpers ───────────────────────────────────────────────────────

    public function isUncertain(): bool
    {
        return $this->is_uncertain
            || $this->source === 'handwritten'
            || $this->confidence < 60;
    }
}
