<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Debt;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Regression tests for DebtController::update / destroy tenant isolation.
 */
class DebtUpdateDestroyCrossTenantTest extends TestCase
{
    use RefreshDatabase;

    protected User $a;
    protected User $b;
    protected Client $clientA;
    protected Client $clientB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->a = $this->makePharmacy('a');
        $this->b = $this->makePharmacy('b');
        $this->clientA = Client::create(['user_id' => $this->a->id, 'name' => 'CA', 'credit_limit' => 10000, 'current_debt' => 0, 'balance_due' => 0, 'tier' => 'Normal']);
        $this->clientB = Client::create(['user_id' => $this->b->id, 'name' => 'CB', 'credit_limit' => 10000, 'current_debt' => 0, 'balance_due' => 0, 'tier' => 'Normal']);
    }

    protected function makePharmacy(string $slug, string $role = 'pharmacy'): User
    {
        $plan = Plan::first() ?? Plan::create([
            'name' => 'Test Plan',
            'price' => 0,
            'duration_days' => 30,
            'is_trial' => true,
            'is_active' => true,
        ]);

        $user = User::create([
            'name' => 'User ' . $slug,
            'email' => $slug . '-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => $role,
        ]);

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'starts_at' => now()->subDay()->toDateString(),
            'ends_at' => now()->addMonth()->toDateString(),
            'status' => 'active',
        ]);

        return $user;
    }

    public function test_cannot_move_own_debt_to_another_tenants_client(): void
    {
        Sanctum::actingAs($this->a);
        $debt = Debt::create(['user_id' => $this->a->id, 'client_id' => $this->clientA->id, 'amount' => 10, 'status' => 'unpaid']);
        $this->clientA->update(['current_debt' => 10, 'balance_due' => 10]);

        $this->putJson("/api/debts/{$debt->id}", ['client_id' => $this->clientB->id])->assertStatus(403);

        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
        $this->assertSame(10.0, (float) $this->clientA->fresh()->current_debt);
        $this->assertSame($this->clientA->id, $debt->fresh()->client_id);
    }

    public function test_cannot_update_or_delete_another_tenants_debt(): void
    {
        $debtB = Debt::create(['user_id' => $this->b->id, 'client_id' => $this->clientB->id, 'amount' => 40, 'status' => 'unpaid']);
        $this->clientB->update(['current_debt' => 40, 'balance_due' => 40]);

        Sanctum::actingAs($this->a);
        $this->putJson("/api/debts/{$debtB->id}", ['amount' => 1])->assertStatus(403);
        $this->deleteJson("/api/debts/{$debtB->id}")->assertStatus(403);

        $this->assertNotNull(Debt::find($debtB->id));
        $this->assertSame(40.0, (float) $this->clientB->fresh()->current_debt);
    }

    public function test_changing_amount_adjusts_only_the_owners_client(): void
    {
        Sanctum::actingAs($this->a);
        $debt = Debt::create(['user_id' => $this->a->id, 'client_id' => $this->clientA->id, 'amount' => 10, 'status' => 'unpaid']);
        $this->clientA->update(['current_debt' => 10, 'balance_due' => 10]);

        $this->putJson("/api/debts/{$debt->id}", ['amount' => 25])->assertOk();

        $this->assertSame(25.0, (float) $this->clientA->fresh()->current_debt);
        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
    }

    public function test_deleting_own_debt_reduces_client_debt(): void
    {
        Sanctum::actingAs($this->a);
        $debt = Debt::create(['user_id' => $this->a->id, 'client_id' => $this->clientA->id, 'amount' => 10, 'status' => 'unpaid']);
        $this->clientA->update(['current_debt' => 10, 'balance_due' => 10]);

        $this->deleteJson("/api/debts/{$debt->id}")->assertOk();

        $this->assertNull(Debt::find($debt->id));
        $this->assertSame(0.0, (float) $this->clientA->fresh()->current_debt);
    }
}
