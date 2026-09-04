<?php

namespace Tests\Feature;

use App\Models\Payment;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use App\Services\SubscriptionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Business-rule validation for account types / subscription pricing.
 *
 * Covers the 12 validation scenarios:
 *  store free functionality, no auto pharmacy, store sees/charged pharmacy
 *  pricing, conversion only after verified payment, failed payment unchanged,
 *  drug store pricing isolation, no drug-store->pharmacy conversion, pharmacy
 *  pricing, server-side pricing, and no frontend price/type manipulation.
 */
class BusinessTypeSubscriptionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Pharmacy vs Drug Store price sets, distinct per plan.
        Plan::create(['name' => 'أساسية', 'slug' => 'basic', 'price' => 5, 'monthly_price' => 5, 'yearly_price' => 48, 'drug_store_monthly_price' => 6, 'drug_store_yearly_price' => 58, 'duration_days' => 30, 'max_products' => 1000, 'max_users' => 10, 'is_active' => true]);
        Plan::create(['name' => 'متقدمة', 'slug' => 'smart', 'price' => 15, 'monthly_price' => 15, 'yearly_price' => 144, 'drug_store_monthly_price' => 18, 'drug_store_yearly_price' => 173, 'duration_days' => 30, 'max_products' => 5000, 'max_users' => 10, 'is_active' => true]);
    }

    private function makeUser(string $role, ?string $accountType = null): User
    {
        return User::create([
            'name' => ucfirst($role),
            'email' => strtolower($role) . '_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => $role,
            'account_type' => $accountType ?? $role,
        ]);
    }

    private function basic(): Plan
    {
        return Plan::where('slug', 'basic')->firstOrFail();
    }

    /** 1) A new Store can use marketplace/store functionality without a subscription. */
    public function test_store_can_use_store_functionality_without_subscription(): void
    {
        $store = $this->makeUser('store', 'store');
        $this->assertNull(SubscriptionService::latestFor($store));

        // Marketplace listing route is gated by subscription.active + feature:
        // marketplace, but a store must pass freely.
        $this->actingAs($store, 'sanctum')->getJson('/api/marketplace/my-listings')
            ->assertOk();

        // Store orders (Sales) page is in the subscription.active group too.
        $this->actingAs($store, 'sanctum')->getJson('/api/orders')->assertOk();
    }

    /** 2) A new Store does not automatically become Pharmacy. */
    public function test_new_store_does_not_automatically_become_pharmacy(): void
    {
        $store = $this->makeUser('store', 'store');
        $this->assertSame('store', $store->account_type);
        $this->assertSame('store', $store->role);
        $this->assertSame('store', $store->effectiveAccountType());
    }

    /** 3) A Store can view Pharmacy upgrade plans (with pharmacy pricing). */
    public function test_store_can_view_pharmacy_upgrade_plans(): void
    {
        $store = $this->makeUser('store', 'store');
        $this->actingAs($store, 'sanctum')->getJson('/api/subscription/plans')
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonFragment(['effective_pricing_type' => 'pharmacy'])
            ->assertJsonFragment(['effective_monthly_price' => 5.0]);
    }

    /** 4) A Store is charged PHARMACY pricing when subscribing. */
    public function test_store_is_charged_pharmacy_pricing(): void
    {
        $store = $this->makeUser('store', 'store');
        $this->actingAs($store, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
        ])->assertStatus(201);

        $pay = Payment::where('user_id', $store->id)->firstOrFail();
        $this->assertSame((float) round(5 * 1500), (float) $pay->amount);
    }

    /** 5) A Store remains Store until the payment is verified. */
    public function test_store_remains_store_until_payment_verified(): void
    {
        $store = $this->makeUser('store', 'store');
        $pay = Payment::create([
            'user_id' => $store->id,
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
            'amount' => round(5 * 1500),
            'currency' => 'IQD',
            'method' => 'gateway',
            'status' => 'pending',
        ]);

        // Pending payment: no conversion yet.
        $store->refresh();
        $this->assertSame('store', $store->account_type);
        $sub = Subscription::where('user_id', $store->id)->latest('id')->first();
        $this->assertNull($sub);
        $this->assertSame('store', $store->effectiveAccountType());
    }

    /** 6) A successful Pharmacy subscription converts the Store -> Pharmacy. */
    public function test_successful_pharmacy_subscription_converts_store_to_pharmacy(): void
    {
        $store = $this->makeUser('store', 'store');

        $this->actingAs($store, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
        ])->assertStatus(201);

        $pay = Payment::where('user_id', $store->id)->firstOrFail();

        // Verified payment callback runs the lifecycle AND the conversion.
        $this->getJson('/api/payment/simulate/' . $pay->id)
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $store->refresh();
        $this->assertSame('pharmacy', $store->account_type);
        $this->assertSame('pharmacy', $store->role);
        $this->assertSame('pharmacy', $store->effectiveAccountType());

        $sub = Subscription::where('user_id', $store->id)->latest('id')->firstOrFail();
        $this->assertSame($this->basic()->id, $sub->plan_id);
        $this->assertSame('active', $sub->status);
    }

    /** 7) A failed payment keeps the Store unchanged. */
    public function test_failed_payment_keeps_store_unchanged(): void
    {
        $store = $this->makeUser('store', 'store');
        $pay = Payment::create([
            'user_id' => $store->id,
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
            'amount' => round(5 * 1500),
            'currency' => 'IQD',
            'method' => 'gateway',
            'status' => 'pending',
        ]);

        $this->postJson('/api/payment/callback/' . $pay->id, ['status' => 'failed'])->assertOk();

        $pay->refresh();
        $this->assertSame('failed', $pay->status);

        $store->refresh();
        $this->assertSame('store', $store->account_type);
        $this->assertSame('store', $store->effectiveAccountType());
        $this->assertNull(Subscription::where('user_id', $store->id)->latest('id')->first());
    }

    /** 8) A Drug Store sees only Drug Store prices. */
    public function test_drug_store_sees_only_drug_store_prices(): void
    {
        $ds = $this->makeUser('drug_store', 'drug_store');
        $this->actingAs($ds, 'sanctum')->getJson('/api/subscription/plans')
            ->assertOk()
            ->assertJsonFragment(['effective_pricing_type' => 'drug_store'])
            ->assertJsonFragment(['effective_monthly_price' => 6.0])
            ->assertJsonMissing(['effective_monthly_price' => 5.0]);
    }

    /** 9) A Drug Store subscription does NOT convert it into Pharmacy. */
    public function test_drug_store_subscription_does_not_convert_to_pharmacy(): void
    {
        $ds = $this->makeUser('drug_store', 'drug_store');

        $this->actingAs($ds, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
        ])->assertStatus(201);
        $pay = Payment::where('user_id', $ds->id)->firstOrFail();

        $this->getJson('/api/payment/simulate/' . $pay->id)
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $ds->refresh();
        $this->assertSame('drug_store', $ds->account_type);
        $this->assertSame('drug_store', $ds->effectiveAccountType());
        $sub = Subscription::where('user_id', $ds->id)->latest('id')->firstOrFail();
        $this->assertSame('active', $sub->status);
    }

    /** 10) A Pharmacy sees Pharmacy prices. */
    public function test_pharmacy_sees_pharmacy_prices(): void
    {
        $ph = $this->makeUser('pharmacy', 'pharmacy');
        $this->actingAs($ph, 'sanctum')->getJson('/api/subscription/plans')
            ->assertOk()
            ->assertJsonFragment(['effective_pricing_type' => 'pharmacy'])
            ->assertJsonFragment(['effective_monthly_price' => 5.0])
            ->assertJsonMissing(['effective_monthly_price' => 6.0]);
    }

    /** 11) Backend calculates all prices server-side. */
    public function test_backend_calculates_prices_server_side(): void
    {
        // The checkout payload carries only plan_id + billing; any client-supplied
        // amount is ignored because the backend derives it from the DB plan.
        $ph = $this->makeUser('pharmacy', 'pharmacy');
        $this->actingAs($ph, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $this->basic()->id,
            'billing' => 'yearly',
            'amount' => 1, // ignored
        ])->assertStatus(201);

        $pay = Payment::where('user_id', $ph->id)->firstOrFail();
        $this->assertSame((float) round(48 * 1500), (float) $pay->amount);
    }

    /** 12) A customer cannot manipulate account type or price from the frontend. */
    public function test_customer_cannot_manipulate_account_type_or_price(): void
    {
        $ds = $this->makeUser('drug_store', 'drug_store');

        // Even if the "store"/"pharmacy" account_type is sent, the backend keys
        // off the AUTHENTICATED user's account_type, so a drug store is charged
        // the drug store price.
        $this->actingAs($ds, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $this->basic()->id,
            'billing' => 'monthly',
            'account_type' => 'pharmacy',
        ])->assertStatus(201);

        $pay = Payment::where('user_id', $ds->id)->firstOrFail();
        $this->assertSame((float) round(6 * 1500), (float) $pay->amount);

        // The drug store is unchanged (account_type/role not tampered with).
        $ds->refresh();
        $this->assertSame('drug_store', $ds->account_type);
        $this->assertSame('drug_store', $ds->effectiveAccountType());
    }
}
