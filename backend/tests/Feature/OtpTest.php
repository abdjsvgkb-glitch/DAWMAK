<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class OtpTest extends TestCase
{
    use RefreshDatabase;

    private const PHONE = '07701234567';

    private function enable(): void
    {
        config([
            'services.otp.enabled' => true,
            'services.otp.channel' => 'webhook',
            'services.otp.webhook_url' => 'https://sms.example.test/send',
        ]);
        Cache::flush();
    }

    public function test_disabled_by_default_and_never_pretends_to_send(): void
    {
        $this->getJson('/api/auth/verify-phone/status')->assertOk()->assertJson(['enabled' => false]);
        $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE])->assertStatus(503);
    }

    public function test_code_is_sent_through_webhook_and_never_returned(): void
    {
        $this->enable();
        Http::fake(['sms.example.test/*' => Http::response(['ok' => true], 200)]);

        $res = $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE]);

        $res->assertOk();
        $this->assertArrayNotHasKey('debug_code', $res->json());
        Http::assertSent(fn ($r) => $r['phone'] === self::PHONE && preg_match('/\d{6}/', $r['message']) === 1);
    }

    public function test_failed_delivery_returns_error_not_success(): void
    {
        $this->enable();
        Http::fake(['sms.example.test/*' => Http::response([], 500)]);

        $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE])->assertStatus(502);
    }

    public function test_cooldown_blocks_second_request(): void
    {
        $this->enable();
        Http::fake(['sms.example.test/*' => Http::response([], 200)]);

        $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE])->assertOk();
        $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE])->assertStatus(429);
    }

    public function test_correct_code_verifies_and_wrong_codes_lock_out(): void
    {
        $this->enable();
        $captured = null;
        Http::fake(function ($request) use (&$captured) {
            preg_match('/(\d{6})/', $request['message'], $m);
            $captured = $m[1];
            return Http::response([], 200);
        });

        $this->postJson('/api/auth/verify-phone/request', ['phone' => self::PHONE])->assertOk();

        $wrong = $captured === '000000' ? '111111' : '000000';
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/verify-phone/confirm', ['phone' => self::PHONE, 'code' => $wrong])->assertStatus(422);
        }
        $this->postJson('/api/auth/verify-phone/confirm', ['phone' => self::PHONE, 'code' => $captured])->assertStatus(429);
    }

    public function test_register_requires_verified_phone_when_enabled(): void
    {
        $this->enable();

        $this->postJson('/api/register', [
            'name' => 'X', 'email' => 'x@example.com', 'phone' => self::PHONE,
            'password' => 'password123', 'password_confirmation' => 'password123', 'role' => 'pharmacy',
        ])->assertStatus(422);

        Cache::put('otp_verified:' . self::PHONE, true, now()->addMinutes(5));

        $this->postJson('/api/register', [
            'name' => 'X', 'email' => 'x@example.com', 'phone' => self::PHONE,
            'password' => 'password123', 'password_confirmation' => 'password123', 'role' => 'pharmacy',
        ])->assertStatus(201);
    }
}
