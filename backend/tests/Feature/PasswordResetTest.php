<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['mail.default' => 'array']);
    }

    private function user(): User
    {
        return User::create([
            'name' => 'Reset User',
            'email' => 'reset-' . uniqid() . '@example.com',
            'password' => 'oldpassword1',
            'role' => 'pharmacy',
        ]);
    }

    private function seedCode(string $email, string $code, int $attempts = 0, ?\DateTimeInterface $expires = null): void
    {
        DB::table('password_reset_codes')->insert([
            'email' => strtolower($email),
            'code_hash' => Hash::make($code),
            'attempts' => $attempts,
            'expires_at' => $expires ?? now()->addMinutes(10),
            'created_at' => now()->subMinutes(5),
            'updated_at' => now()->subMinutes(5),
        ]);
    }

    public function test_forgot_password_response_is_identical_for_unknown_email(): void
    {
        $u = $this->user();

        $known = $this->postJson('/api/auth/forgot-password', ['email' => $u->email]);
        $unknown = $this->postJson('/api/auth/forgot-password', ['email' => 'nobody@example.com']);

        $known->assertOk();
        $unknown->assertOk();
        $this->assertSame($known->json(), $unknown->json());
        $this->assertSame(1, DB::table('password_reset_codes')->count());
        $this->assertSame(0, DB::table('password_reset_codes')->where('email', 'nobody@example.com')->count());
    }

    public function test_reset_with_correct_code_changes_password_and_revokes_tokens(): void
    {
        $u = $this->user();
        $u->createToken('old');
        $this->seedCode($u->email, '123456');

        $this->postJson('/api/auth/reset-password', [
            'email' => $u->email,
            'code' => '123456',
            'password' => 'brandnewpass1',
            'password_confirmation' => 'brandnewpass1',
        ])->assertOk();

        $this->assertTrue(Hash::check('brandnewpass1', $u->fresh()->password));
        $this->assertSame(0, $u->tokens()->count());
        $this->assertSame(0, DB::table('password_reset_codes')->count());
    }

    public function test_wrong_code_is_rejected_and_locks_after_five_attempts(): void
    {
        $u = $this->user();
        $this->seedCode($u->email, '123456');

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/reset-password', [
                'email' => $u->email, 'code' => '000000',
                'password' => 'brandnewpass1', 'password_confirmation' => 'brandnewpass1',
            ])->assertStatus(422);
        }

        // The right code no longer works once attempts are exhausted.
        $this->postJson('/api/auth/reset-password', [
            'email' => $u->email, 'code' => '123456',
            'password' => 'brandnewpass1', 'password_confirmation' => 'brandnewpass1',
        ])->assertStatus(422);

        $this->assertTrue(Hash::check('oldpassword1', $u->fresh()->password));
    }

    public function test_expired_code_is_rejected(): void
    {
        $u = $this->user();
        $this->seedCode($u->email, '123456', 0, now()->subMinute());

        $this->postJson('/api/auth/reset-password', [
            'email' => $u->email, 'code' => '123456',
            'password' => 'brandnewpass1', 'password_confirmation' => 'brandnewpass1',
        ])->assertStatus(422);

        $this->assertTrue(Hash::check('oldpassword1', $u->fresh()->password));
    }
}
