<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthRoleNormalizationTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_returns_normalized_role_for_drug_store(): void
    {
        $response = $this->postJson('/api/register', [
            'name' => 'Supplier Test',
            'email' => 'supplier-role@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'مذخر',
        ]);

        $response->assertStatus(201);
        $response->assertJsonPath('user.role', 'drug_store');
        // A drug store must NEVER be silently converted to pharmacy.
        $response->assertJsonPath('user.account_type', 'drug_store');
    }

    public function test_drug_store_account_type_is_persisted_and_not_converted_to_pharmacy(): void
    {
        $response = $this->postJson('/api/register', [
            'name' => 'DS Owner',
            'email' => 'ds-owner@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'drug_store',
            'account_type' => 'drug_store',
        ]);

        $response->assertStatus(201);
        $user = User::where('email', 'ds-owner@example.com')->first();
        $this->assertNotNull($user);
        $this->assertSame('drug_store', $user->role);
        $this->assertSame('drug_store', $user->account_type);
        $this->assertSame('drug_store', $user->effectiveAccountType());
    }

    public function test_register_without_account_type_derives_it_from_role_once(): void
    {
        $response = $this->postJson('/api/register', [
            'name' => 'Legacy Client',
            'email' => 'legacy-client@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'pharmacy',
        ]);

        $response->assertStatus(201);
        // Legacy clients without account_type still get pharmacy today (role default).
        $response->assertJsonPath('user.account_type', 'pharmacy');
    }
}
