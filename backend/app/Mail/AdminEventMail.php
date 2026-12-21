<?php

namespace App\Mail;

use App\Models\AdminEvent;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;

class AdminEventMail extends Mailable
{
    use SerializesModels;

    public function __construct(public AdminEvent $event)
    {
    }

    public function build(): self
    {
        return $this->subject('[دوامك] ' . $this->event->title)
            ->view('emails.admin-event');
    }
}
