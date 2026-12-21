<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AdminEvent extends Model
{
    protected $fillable = [
        'event_key', 'type', 'title', 'message', 'account_user_id',
        'action_url', 'metadata', 'email_status', 'email_error',
    ];

    protected $casts = ['metadata' => 'array'];

    public function account()
    {
        return $this->belongsTo(User::class, 'account_user_id');
    }

    public function deliveries()
    {
        return $this->hasMany(AdminEventDelivery::class);
    }

    public function refreshEmailStatus(): void
    {
        $statuses = $this->deliveries()->pluck('status');
        $status = $statuses->contains('failed')
            ? 'failed'
            : ($statuses->contains(fn ($value) => in_array($value, ['pending', 'queued'], true)) ? 'queued' : 'sent');

        $this->update(['email_status' => $status]);
    }
}
