<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

class AppNotification extends Notification
{
    use Queueable;

    public string $type;
    public string $title;
    public string $message;
    public ?string $link;

    public function __construct(string $type, string $title, string $message, ?string $link = null)
    {
        $this->type = $type;
        $this->title = $title;
        $this->message = $message;
        $this->link = $link;
    }

    public function via($notifiable): array
    {
        return ['database'];
    }

    public function toDatabase($notifiable): array
    {
        return [
            'type' => $this->type,
            'title' => $this->title,
            'message' => $this->message,
            'link' => $this->link,
        ];
    }
}
