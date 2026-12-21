<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#1f2937;line-height:1.8;max-width:600px;margin:auto">
    <p style="color:#047857;font-weight:bold">دوامك · تنبيه إداري</p>
    <h2 style="margin-bottom:8px">{{ $event->title }}</h2>
    <p>{{ $event->message }}</p>
    @if ($event->account)
        <p>الحساب: {{ $event->account->name }} ({{ $event->account->email }})</p>
    @endif
    @if ($event->action_url)
        <p><a href="{{ rtrim(config('app.url'), '/') . $event->action_url }}">فتح التفاصيل</a></p>
    @endif
    <p style="font-size:12px;color:#6b7280">{{ $event->created_at?->format('Y-m-d H:i') }}</p>
</div>
