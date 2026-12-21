<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Delivers a phone verification code. The channel is chosen with OTP_CHANNEL:
 *   - "webhook": POST {phone, message} as JSON to OTP_WEBHOOK_URL (any SMS /
 *                WhatsApp / Telegram gateway can sit behind this URL).
 *   - "log":     writes to laravel.log. Local development only.
 *   - anything else: no channel configured, send() returns false.
 */
class OtpSender
{
    public static function channel(): string
    {
        return strtolower((string) config('services.otp.channel', 'none'));
    }

    public static function isConfigured(): bool
    {
        $c = self::channel();
        if ($c === 'webhook') {
            return (string) config('services.otp.webhook_url', '') !== '';
        }
        return $c === 'log' && app()->isLocal();
    }

    public function send(string $phone, string $message): bool
    {
        $channel = self::channel();

        if ($channel === 'log' && app()->isLocal()) {
            Log::info('OTP (log channel)', ['phone' => $phone, 'message' => $message]);
            return true;
        }

        if ($channel === 'webhook') {
            $url = (string) config('services.otp.webhook_url', '');
            if ($url === '') {
                return false;
            }
            try {
                $headers = [];
                if ($token = config('services.otp.webhook_token')) {
                    $headers['Authorization'] = 'Bearer ' . $token;
                }
                $res = Http::withHeaders($headers)->timeout(10)
                    ->post($url, ['phone' => $phone, 'message' => $message]);
                return $res->successful();
            } catch (\Throwable $e) {
                Log::warning('OTP webhook failed', ['error' => $e->getMessage()]);
                return false;
            }
        }

        return false;
    }
}
