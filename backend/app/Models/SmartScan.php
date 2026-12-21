<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SmartScan extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'scan_type',
        'status',
        'image_path',
        'extracted_data',
        'confidence',
        'error',
    ];

    protected $casts = [
        'extracted_data' => 'array',
        'confidence' => 'decimal:2',
    ];

    // ─── Statuses ──────────────────────────────────────────────────────
    const STATUS_PENDING    = 'pending';
    const STATUS_PROCESSED  = 'processed';
    const STATUS_DRAFT      = 'draft';
    const STATUS_CONFIRMED  = 'confirmed';
    const STATUS_CANCELLED  = 'cancelled';
    const STATUS_FAILED     = 'failed';

    // ─── Scan Types ────────────────────────────────────────────────────
    const TYPE_INVOICE     = 'invoice';
    const TYPE_INVENTORY   = 'inventory';
    const TYPE_RECEIPT     = 'receipt';
    const TYPE_PRESCRIPTION = 'prescription';

    const VALID_TYPES = [
        self::TYPE_INVOICE,
        self::TYPE_INVENTORY,
        self::TYPE_RECEIPT,
        self::TYPE_PRESCRIPTION,
    ];

    // ─── Relationships ─────────────────────────────────────────────────

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function items()
    {
        return $this->hasMany(SmartScanItem::class, 'smart_scan_id');
    }

    // ─── Scopes ────────────────────────────────────────────────────────

    public function scopeForUser($query, int $userId)
    {
        return $query->where('user_id', $userId);
    }
}
