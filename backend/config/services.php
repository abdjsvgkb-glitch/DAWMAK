<?php

return [

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-3.6-flash'),
    ],

    'otp' => [
        'enabled' => (bool) env('OTP_ENABLED', false),
        'channel' => env('OTP_CHANNEL', 'none'),
        'webhook_url' => env('OTP_WEBHOOK_URL', ''),
        'webhook_token' => env('OTP_WEBHOOK_TOKEN'),
    ],

    'admin_alerts' => [
        'enabled' => (bool) env('ADMIN_ALERTS_ENABLED', false),
        'recipients' => array_values(array_filter(array_map('trim', explode(',', (string) env('ADMIN_ALERT_EMAILS', ''))))),
    ],

    'openai' => [
        'key' => env('OPENAI_API_KEY'),
    ],

];
