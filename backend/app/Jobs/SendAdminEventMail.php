<?php

namespace App\Jobs;

use App\Mail\AdminEventMail;
use App\Models\AdminEventDelivery;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Mail;
use Throwable;

class SendAdminEventMail implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public int $timeout = 20;

    public function __construct(public int $deliveryId)
    {
    }

    public function handle(): void
    {
        $delivery = AdminEventDelivery::with('event.account')->findOrFail($this->deliveryId);
        if ($delivery->status === 'sent') {
            return;
        }

        Mail::to($delivery->recipient)->send(new AdminEventMail($delivery->event));
        $delivery->update(['status' => 'sent', 'sent_at' => now(), 'error' => null]);
        $delivery->event->refreshEmailStatus();
    }

    public function failed(?Throwable $exception): void
    {
        $delivery = AdminEventDelivery::with('event')->find($this->deliveryId);
        if (!$delivery) return;

        $delivery->update([
            'status' => 'failed',
            'error' => mb_substr($exception?->getMessage() ?? 'فشل إرسال البريد.', 0, 2000),
        ]);
        $delivery->event->refreshEmailStatus();
    }
}
