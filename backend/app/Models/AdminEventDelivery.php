<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AdminEventDelivery extends Model
{
    protected $fillable = ['admin_event_id', 'recipient', 'status', 'error', 'sent_at'];

    protected $casts = ['sent_at' => 'datetime'];

    public function event()
    {
        return $this->belongsTo(AdminEvent::class, 'admin_event_id');
    }
}
