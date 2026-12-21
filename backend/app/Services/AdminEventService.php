<?php

namespace App\Services;

use App\Jobs\SendAdminEventMail;
use App\Models\AdminEvent;
use App\Models\User;
use Illuminate\Support\Facades\Log;

class AdminEventService
{
    public function record(
        string $type,
        string $title,
        string $message,
        ?User $account = null,
        array $metadata = [],
        ?string $actionUrl = null,
        ?string $eventKey = null,
    ): AdminEvent {
        $event = $eventKey
            ? AdminEvent::firstOrCreate(['event_key' => $eventKey], [
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'account_user_id' => $account?->id,
                'action_url' => $actionUrl,
                'metadata' => $metadata,
                'email_status' => 'skipped',
            ])
            : AdminEvent::create([
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'account_user_id' => $account?->id,
                'action_url' => $actionUrl,
                'metadata' => $metadata,
                'email_status' => 'skipped',
            ]);

        if ($eventKey && !$event->wasRecentlyCreated) return $event->load('deliveries');

        $recipients = collect(config('services.admin_alerts.recipients', []))
            ->filter(fn ($email) => is_string($email) && filter_var(trim($email), FILTER_VALIDATE_EMAIL))
            ->map(fn ($email) => strtolower(trim($email)))
            ->unique()
            ->values();

        if (!config('services.admin_alerts.enabled') || $recipients->isEmpty() || config('mail.default') === 'log') {
            return $event;
        }
        if (config('queue.default') === 'sync') {
            $event->update(['email_status' => 'skipped', 'email_error' => 'يحتاج إرسال البريد إلى عامل طابور يعمل بالخلفية.']);
            return $event;
        }

        foreach ($recipients as $recipient) {
            $delivery = $event->deliveries()->firstOrCreate(['recipient' => $recipient], ['status' => 'queued']);
            if ($delivery->wasRecentlyCreated) SendAdminEventMail::dispatch($delivery->id)->afterCommit();
        }

        $event->refreshEmailStatus();
        if ($event->email_status === 'failed') {
            Log::warning('One or more admin alert emails failed', ['admin_event_id' => $event->id]);
        }

        return $event->fresh(['deliveries']);
    }
}
