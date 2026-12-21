<?php

namespace App\Http\Controllers;

use App\Services\OtpSender;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class OtpController extends Controller
{
    public static function enabled(): bool
    {
        return (bool) config('services.otp.enabled', false) && OtpSender::isConfigured();
    }

    private static function hash(string $phone, string $code): string
    {
        return hash_hmac('sha256', $phone . '|' . $code, (string) config('app.key'));
    }

    public function status()
    {
        return response()->json(['enabled' => self::enabled()]);
    }

    public function requestCode(Request $request, OtpSender $sender)
    {
        if (!self::enabled()) {
            return response()->json(['message' => 'التحقق برقم الهاتف غير مفعّل حالياً.'], 503);
        }

        $validated = $request->validate([
            'phone' => ['required', 'string', 'regex:/^07[0-9]{9}$/'],
        ]);
        $phone = trim($validated['phone']);

        // One code per phone per 60 seconds (stops SMS bombing / cost abuse).
        if (!Cache::add("otp_cooldown:{$phone}", 1, 60)) {
            return response()->json(['message' => 'انتظر دقيقة قبل طلب رمز جديد.'], 429);
        }

        $code = (string) random_int(100000, 999999);
        Cache::put("otp:{$phone}", self::hash($phone, $code), now()->addMinutes(5));
        Cache::forget("otp_attempts:{$phone}");

        $sent = $sender->send($phone, "رمز التحقق الخاص بك في دومك: {$code} (صالح 5 دقائق)");
        if (!$sent) {
            Cache::forget("otp:{$phone}");
            Cache::forget("otp_cooldown:{$phone}");
            return response()->json(['message' => 'تعذر إرسال الرمز. حاول لاحقاً.'], 502);
        }

        // The code is never returned in the response.
        return response()->json(['success' => true, 'message' => 'تم إرسال رمز التحقق.']);
    }

    public function confirmCode(Request $request)
    {
        if (!self::enabled()) {
            return response()->json(['message' => 'التحقق برقم الهاتف غير مفعّل حالياً.'], 503);
        }

        $validated = $request->validate([
            'phone' => ['required', 'string', 'regex:/^07[0-9]{9}$/'],
            'code' => ['required', 'string', 'size:6'],
        ]);
        $phone = trim($validated['phone']);

        $attempts = (int) Cache::get("otp_attempts:{$phone}", 0);
        if ($attempts >= 5) {
            Cache::forget("otp:{$phone}");
            return response()->json(['message' => 'تجاوزت عدد المحاولات. اطلب رمزاً جديداً.'], 429);
        }

        $expected = Cache::get("otp:{$phone}");
        if (!$expected || !hash_equals((string) $expected, self::hash($phone, trim($validated['code'])))) {
            Cache::put("otp_attempts:{$phone}", $attempts + 1, now()->addMinutes(5));
            return response()->json(['message' => 'رمز التحقق غير صحيح أو منتهي الصلاحية.'], 422);
        }

        Cache::forget("otp:{$phone}");
        Cache::forget("otp_attempts:{$phone}");
        Cache::put("otp_verified:{$phone}", true, now()->addMinutes(15));

        return response()->json(['success' => true, 'verified' => true]);
    }
}
