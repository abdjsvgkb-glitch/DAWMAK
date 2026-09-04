<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Debt;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Security Fix #1 (C-1a) — Cross-tenant IDOR regression tests for DebtController::store.
 *
 * Guards that a user may only create a debt against a client they own
 * (tenant isolation on client_id), and that a rejected cross-tenant attempt
 * leaves the other tenant's debt data untouched and creates no debt record.
 */
class DebtControllerCrossTenantTest extends TestCase
{
    protected $pharmacyA;
    protected $pharmacyB;
    protected $clientA;
    protected $clientB;
    protected $plan;
    protected $debtIds = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->plan = Plan::create([
            'name' => 'Debt Audit Plan',
            'price' => 0,
            'duration_days' => 30,
            'is_trial' => true,
            'is_active' => true,
        ]);

        $this->pharmacyA = $this->makePharmacy('debtA');
        $this->pharmacyB = $this->makePharmacy('debtB');

        $this->clientA = Client::create([
            'user_id' => $this->pharmacyA->id,
            'name' => 'Debt Client Owned By A',
            'credit_limit' => 10000,
            'current_debt' => 0,
            'balance_due' => 0,
            'tier' => 'Normal',
        ]);

        $this->clientB = Client::create([
            'user_id' => $this->pharmacyB->id,
            'name' => 'Debt Client Owned By B',
            'credit_limit' => 10000,
            'current_debt' => 0,
            'balance_due' => 0,
            'tier' => 'Normal',
        ]);
    }

    protected function makePharmacy(string $slug): User
    {
        $user = User::create([
            'name' => 'Pharmacy ' . $slug,
            'email' => $slug . '-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'pharmacy',
        ]);

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $this->plan->id,
            'starts_at' => now()->subDay()->toDateString(),
            'ends_at' => now()->addMonth()->toDateString(),
            'status' => 'active',
        ]);

        return $user;
    }

    public function test_pharmacy_a_can_create_debt_against_its_own_client(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $response = $this->postJson('/api/debts', [
            'client_id' => $this->clientA->id,
            'amount' => 25,
            'notes' => 'own client debt',
        ]);

        $response->assertStatus(201);
        $response->assertJsonPath('client_id', $this->clientA->id);
        $response->assertJsonPath('user_id', $this->pharmacyA->id);

        // Client A's debt and balance ONLY for the owner.
        $this->assertSame(25.0, (float) $this->clientA->fresh()->current_debt);
        $this->assertSame(25.0, (float) $this->clientA->fresh()->balance_due);

        $this->debtIds[] = $response->json('id');
    }

    public function test_pharmacy_a_cannot_create_debt_against_pharmacy_b_client(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $this->postJson('/api/debts', [
            'client_id' => $this->clientB->id,
            'amount' => 25,
            'notes' => 'cross-tenant attempt',
        ])->assertStatus(403);

        // Pharmacy B's client is untouched.
        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
        $this->assertSame(0.0, (float) $this->clientB->fresh()->balance_due);

        // No debt record was created against Pharmacy B's client.
        $this->assertSame(0, Debt::where('client_id', $this->clientB->id)->count());
        // And no debt record at all was created by Pharmacy A's cross-tenant attempt.
        $this->assertSame(0, Debt::where('user_id', $this->pharmacyA->id)->count());
    }

    public function test_pharmacy_a_cannot_create_debt_without_a_foreign_client_side_effect(): void
    {
        // A user with no own clients cannot reference another tenant's client.
        Sanctum::actingAs($this->pharmacyA);

        $this->postJson('/api/debts', [
            'client_id' => $this->clientB->id,
            'amount' => 5,
        ])->assertStatus(403);

        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
        $this->assertSame(0, Debt::where('user_id', $this->pharmacyA->id)->count());
    }

    protected function tearDown(): void
    {
        if (!empty($this->debtIds)) {
            DB::table('debts')->whereIn('id', $this->debtIds)->delete();
        }

        $userIds = [];
        foreach (['pharmacyA', 'pharmacyB'] as $prop) {
            if (isset($this->{$prop})) {
                $userIds[] = $this->{$prop}->id;
            }
        }

        foreach (['clientA', 'clientB'] as $prop) {
            if (isset($this->{$prop})) {
                DB::table('clients')->where('id', $this->{$prop}->id)->delete();
            }
        }

        if (!empty($userIds)) {
            DB::table('notifications')->whereIn('notifiable_id', $userIds)->delete();
            DB::table('subscriptions')->whereIn('user_id', $userIds)->delete();
            DB::table('debts')->whereIn('user_id', $userIds)->delete();
            DB::table('users')->whereIn('id', $userIds)->delete();
        }

        if (isset($this->plan)) {
            DB::table('plans')->where('id', $this->plan->id)->delete();
        }

        parent::tearDown();
    }
}
