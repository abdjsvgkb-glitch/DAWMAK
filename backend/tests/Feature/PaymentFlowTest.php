<?php

namespace Tests\Feature;

use App\Models\Payment;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use App\Services\SubscriptionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PaymentFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Plan::create(['name' => 'أساسية', 'slug' => 'basic', 'price' => 5, 'monthly_price' => 5, 'yearly_price' => 50, 'duration_days' => 30, 'max_products' => 1000, 'max_users' => 10, 'is_active' => true]);
        Plan::create(['name' => 'متقدمة', 'slug' => 'smart', 'price' => 15, 'monthly_price' => 15, 'yearly_price' => 150, 'duration_days' => 30, 'max_products' => 5000, 'max_users' => 10, 'is_active' => true]);
    }

    private function makePharmacy(): User
    {
        $plan = Plan::where('slug', 'basic')->first();
        $user = User::create([
            'name' => 'Pharmacy',
            'email' => 'pharm_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => 'pharmacy',
        ]);
        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'starts_at' => today(),
            'ends_at' => today()->addDays(30),
            'status' => 'active',
        ]);
        return $user;
    }

    public function test_checkout_creates_pending_iqd_payment_and_simulated_callback_activates_upgrade(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        // 1) Backend derives the un-trusted amount from the plan in IQD.
        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $smart->id,
            'billing' => 'monthly',
        ])->assertStatus(201)
            ->assertJsonPath('payment.currency', 'IQD')
            ->assertJsonPath('payment.status', 'pending')
            ->assertJsonPath('redirect_url', fn ($v) => str_contains($v, '/payment/simulate/'));

        $payment = Payment::where('user_id', $user->id)->firstOrFail();
        $this->assertSame('pending', $payment->status);
        $this->assertSame('IQD', $payment->currency);
        $this->assertSame((float) round(15 * 1500), (float) $payment->amount);

        // 2) Provider callback is backend-verified; only then does the
        //    subscription move to the purchased plan. The sandbox simulate
        //    endpoint is called via AJAX from the DAWMAK page (returns JSON),
        //    and the frontend then navigates to the success page itself.
        $this->getJson('/api/payment/simulate/' . $payment->id)
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $payment->refresh();
        $this->assertSame('paid', $payment->status);

        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertSame($smart->id, $sub->plan_id);
        $this->assertSame('active', $sub->status);
    }

    public function test_callback_reports_failed_and_does_not_activate(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $pay = Payment::create([
            'user_id' => $user->id,
            'plan_id' => $smart->id,
            'amount' => round(15 * 1500),
            'currency' => 'IQD',
            'method' => 'gateway',
            'status' => 'pending',
        ]);

        $this->postJson('/api/payment/callback/' . $pay->id, ['status' => 'failed'])
            ->assertOk();

        $pay->refresh();
        $this->assertSame('failed', $pay->status);

        // Subscription must remain on the previous (basic) plan.
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_checkout_rejects_inactive_plan_or_invalid_billing(): void
    {
        $user = $this->makePharmacy();
        $inactive = Plan::create(['name' => 'معطلة', 'slug' => 'off', 'price' => 9, 'monthly_price' => 9, 'duration_days' => 30, 'is_active' => false]);

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $inactive->id,
            'billing' => 'monthly',
        ])->assertStatus(422);

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => Plan::where('slug', 'basic')->first()->id,
            'billing' => 'weekly',
        ])->assertStatus(422);

        $this->assertDatabaseCount('payments', 0);
    }

    public function test_yearly_checkout_applies_20_percent_when_no_yearly_price(): void
    {
        $plan = Plan::create(['name' => 'بدون سنوي', 'slug' => 'noyr', 'price' => 10, 'monthly_price' => 10, 'duration_days' => 30, 'max_products' => 500, 'is_active' => true]);

        $user = User::create([
            'name' => 'No Year',
            'email' => 'noyr_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => 'pharmacy',
        ]);

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $plan->id,
            'billing' => 'yearly',
        ])->assertStatus(201);

        $payment = Payment::where('user_id', $user->id)->firstOrFail();
        $this->assertSame((float) round(10 * 12 * 0.80 * 1500), (float) $payment->amount);
    }

    public function test_pharmacy_owner_hit_user_limit_cannot_create_more_staff(): void
    {
        $plan = Plan::where('slug', 'basic')->first();
        $plan->update(['max_users' => 1]);
        $owner = User::create([
            'name' => 'Owner',
            'email' => 'owner_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => 'pharmacy',
        ]);
        Subscription::create([
            'user_id' => $owner->id,
            'plan_id' => $plan->id,
            'starts_at' => today(),
            'ends_at' => today()->addDays(30),
            'status' => 'active',
        ]);

        // First staff (fills the 1-user limit).
        User::create(['name' => 'Cashier 1', 'email' => 'c1_' . uniqid() . '@example.com', 'password' => bcrypt('password123'), 'role' => 'cashier', 'parent_id' => $owner->id]);

        $this->actingAs($owner, 'sanctum')->postJson('/api/admin/users', [
            'name' => 'Cashier 2',
            'email' => 'c2_' . uniqid() . '@example.com',
            'password' => 'password123',
            'role' => 'cashier',
        ])->assertStatus(403)
            ->assertJsonPath('error', 'plan_limit_reached');
    }

    public function test_manual_payment_request_creates_pending_and_notifies_super_admin(): void
    {
        $admin = User::create([
            'name' => 'Super', 'email' => 'super_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'), 'role' => 'super_admin',
        ]);
        $user = User::create([
            'name' => 'Manual', 'phone' => '07701234567',
            'email' => 'manual_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'), 'role' => 'pharmacy',
        ]);

        $smart = Plan::where('slug', 'smart')->first();

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/manual', [
            'plan_id' => $smart->id,
            'billing' => 'monthly',
            'name' => 'محمد', 'phone' => '07709999999', 'notes' => 'أفضل التواصل مساء',
        ])->assertStatus(201)
            ->assertJsonPath('payment.method', 'manual')
            ->assertJsonPath('payment.status', 'pending');

        $payment = Payment::where('user_id', $user->id)->firstOrFail();
        $this->assertSame('manual', $payment->method);
        $this->assertSame('pending', $payment->status);
        $this->assertSame((float) round(15 * 1500), (float) $payment->amount);
        $this->assertStringContainsString('07709999999', $payment->notes);
        $this->assertStringContainsString('محمد', $payment->notes);

        // Super Admin was notified of the pending manual request.
        $this->assertGreaterThan(0, $admin->unreadNotifications()->count());
        $n = $admin->notifications()->latest()->first();
        $payload = is_array($n->data) ? $n->data : json_decode((string) $n->data, true);
        $this->assertSame('payment_request', $payload['type'] ?? null);
        $this->assertSame('طلب دفع يدوي جديد', $payload['title'] ?? null);
    }

    public function test_super_admin_approving_manual_payment_activates_subscription(): void
    {
        $admin = User::create([
            'name' => 'Super', 'email' => 'super2_' . uniqid() . '@example.com',
            'password' => bcrypt('password123'), 'role' => 'super_admin',
        ]);
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $pay = Payment::create([
            'user_id' => $user->id,
            'plan_id' => $smart->id,
            'billing' => 'monthly',
            'amount' => round(15 * 1500),
            'currency' => 'IQD',
            'method' => 'manual',
            'status' => 'pending',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/manage/payments/{$pay->id}/decision", ['action' => 'approve'])
            ->assertOk()
            ->assertJsonPath('payment.status', 'paid');

        $pay->refresh();
        $this->assertSame('paid', $pay->status);

        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertSame($smart->id, $sub->plan_id);
        $this->assertSame('active', $sub->status);
    }

    public function test_yearly_gateway_payment_grants_a_full_year(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $payment = Payment::create([
            'user_id' => $user->id, 'plan_id' => $smart->id, 'billing' => 'yearly',
            'amount' => 180000, 'currency' => 'IQD', 'method' => 'gateway', 'status' => 'pending',
        ]);

        $this->getJson('/api/payment/simulate/' . $payment->id)->assertOk()->assertJsonPath('status', 'success');

        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertSame(today()->addDays(365)->toDateString(), $sub->ends_at->toDateString());
    }

    public function test_same_plan_renewal_adds_full_period_after_existing_expiry(): void
    {
        $user = $this->makePharmacy();
        $sub = Subscription::where('user_id', $user->id)->firstOrFail();
        $sub->update(['ends_at' => today()->addDays(20)->toDateString()]);
        $this->app->make(SubscriptionService::class)->extend($sub->fresh(), 30);

        $this->assertSame(today()->addDays(50)->toDateString(), $sub->fresh()->ends_at->toDateString());
    }

    public function test_admin_cannot_approve_unverified_gateway_payment(): void
    {
        $admin = User::create(['name' => 'Super', 'email' => 'gateway_admin_' . uniqid() . '@example.com', 'password' => bcrypt('password123'), 'role' => 'super_admin']);
        $user = $this->makePharmacy();
        $pay = Payment::create(['user_id' => $user->id, 'plan_id' => Plan::where('slug', 'smart')->value('id'), 'amount' => 1000, 'currency' => 'IQD', 'method' => 'gateway', 'status' => 'pending']);

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/payments/{$pay->id}/decision", ['action' => 'approve'])
            ->assertStatus(422);
        $this->assertSame('pending', $pay->fresh()->status);
    }

    public function test_return_endpoint_redirects_browser_into_frontend_result_page(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $pay = Payment::create([
            'user_id' => $user->id,
            'plan_id' => $smart->id,
            'billing' => 'yearly',
            'amount' => round(150 * 1500),
            'currency' => 'IQD',
            'method' => 'gateway',
            'status' => 'pending',
        ]);

        // The customer returns from the gateway; the backend verifies (paid in
        // sandbox) then 302-redirects the browser to the DAWMAK success page.
        $this->getJson('/api/payment/return/' . $pay->id)
            ->assertRedirect();

        $res = $this->get('/api/payment/return/' . $pay->id);
        $location = $res->headers->get('Location') ?? '';
        $this->assertStringContainsString('/subscription/payment/success', $location);
        $this->assertStringNotContainsString(':8000', $location);

        $pay->refresh();
        $this->assertSame('paid', $pay->status);
    }

    public function test_simulate_redirect_url_points_to_frontend_sandbox_page_not_backend(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $smart->id,
            'billing' => 'monthly',
        ])->assertStatus(201)
            ->assertJsonPath('redirect_url', fn ($v) => str_contains($v, '/subscription/payment/simulate/'))
            ->assertJsonPath('redirect_url', fn ($v) => !str_contains($v, ':8000'));
    }

    /*
    |--------------------------------------------------------------------------
    | SECURITY SUITE — the two and only valid activation paths are:
    |   (A) a REAL ZainCash payment verified server-side, or
    |   (B) a Super Admin approving a pending manual request.
    | Simulation is env-gated and can never activate a subscription outside an
    | explicit local/testing/development sandbox with PAYMENT_SIMULATE=true.
    |--------------------------------------------------------------------------
    */

    private function makePendingGatewayPayment(User $user, Plan $plan, string $txn = 'TXN-LOCAL', array $overrides = []): Payment
    {
        return Payment::create(array_merge([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'billing' => 'monthly',
            'amount' => round(15 * 1500),
            'currency' => 'IQD',
            'method' => 'gateway',
            'provider' => 'zaincash',
            'status' => 'pending',
            'transaction_id' => $txn,
        ], $overrides));
    }

    private function enterProductionGateway(): void
    {
        config(['app.env' => 'production']);
        config(['payments.simulate.enabled' => false]);
        config(['payments.zaincash.environment' => 'production']);
        config(['payments.zaincash.merchant_id' => 'merchant_1']);
        config(['payments.zaincash.merchant_secret' => 'secret_1']);
    }

    public function test_simulate_confirm_returns_404_in_production_and_does_not_activate(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart);

        $this->enterProductionGateway();

        // In production the simulated gateway is dead: 404, still pending, no activation.
        $this->getJson('/api/payment/simulate/' . $pay->id)->assertStatus(404);

        $pay->refresh();
        $this->assertSame('pending', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_checkout_without_real_payment_does_not_activate_in_production(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/init' => Http::response('error', 503)]);

        // Customer clicks "Pay" but never completes a real payment.
        $this->actingAs($user, 'sanctum')->postJson('/api/payment/checkout', [
            'plan_id' => $smart->id,
            'billing' => 'monthly',
        ])->assertStatus(502);

        $pay = Payment::where('user_id', $user->id)->firstOrFail();
        $this->assertSame('failed', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_fake_paid_callback_does_not_activate_in_production(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-FAKE');

        $this->enterProductionGateway();
        // Gateway cannot verify the transaction -> inquiry throws -> verification failed.
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response('error', 503)]);

        $this->postJson('/api/payment/callback/' . $pay->id, ['status' => 'paid'])
            ->assertStatus(502);

        $pay->refresh();
        $this->assertSame('pending', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_return_endpoint_without_verification_does_not_activate_in_production(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-RETURN');

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response('error', 503)]);

        // Browser returns from the gateway, but verification fails -> stays pending.
        $this->get('/api/payment/return/' . $pay->id)->assertRedirect();
        $loc = $this->get('/api/payment/return/' . $pay->id)->headers->get('Location') ?? '';
        $this->assertStringNotContainsString('/subscription/payment/success', $loc);

        $pay->refresh();
        $this->assertNotSame('paid', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_verified_zaincash_payment_activates_subscription(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-REAL', ['currency' => 'IQD']);

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response([
            'status' => 'success',
            'order_id' => 'TXN-REAL',
            'amount' => (float) round(15 * 1500),
            'currency' => 'IQD',
        ])]);

        $this->postJson('/api/payment/callback/' . $pay->id, ['status' => 'paid'])
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $pay->refresh();
        $this->assertSame('paid', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertSame($smart->id, $sub->plan_id);
        $this->assertSame('active', $sub->status);
    }

    public function test_verified_payment_with_wrong_amount_does_not_activate(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-AMT');

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response([
            'status' => 'success',
            'order_id' => 'TXN-AMT',
            'amount' => 100,
            'currency' => 'IQD',
        ])]);

        $this->postJson('/api/payment/callback/' . $pay->id)->assertOk()->assertJsonPath('status', 'failed');

        $pay->refresh();
        $this->assertSame('failed', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_verified_payment_with_mismatched_reference_does_not_activate(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-REF');

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response([
            'status' => 'success',
            'order_id' => 'SOME-OTHER-ORDER',
            'amount' => (float) round(15 * 1500),
            'currency' => 'IQD',
        ])]);

        $this->postJson('/api/payment/callback/' . $pay->id)->assertOk()->assertJsonPath('status', 'failed');

        $pay->refresh();
        $this->assertSame('failed', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_duplicate_paid_callback_does_not_activate_twice(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart, 'TXN-DUP');

        $this->enterProductionGateway();
        Http::fake(['https://api.zaincash.iq/transaction/check' => Http::response([
            'status' => 'success',
            'order_id' => 'TXN-DUP',
            'amount' => (float) round(15 * 1500),
            'currency' => 'IQD',
        ])]);

        $this->postJson('/api/payment/callback/' . $pay->id)->assertOk();
        $pay->refresh();
        $this->assertSame('paid', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $firstEndsAt = (string) $sub->ends_at;

        // Replayed/duplicate callback must not extend or re-run activation.
        $this->postJson('/api/payment/callback/' . $pay->id)->assertOk();
        $pay->refresh();
        $this->assertSame('paid', $pay->status);
        $this->assertSame(1, Subscription::where('user_id', $user->id)->count());
        $sub->refresh();
        $this->assertSame($firstEndsAt, (string) $sub->ends_at);
    }

    public function test_manual_request_stays_pending_and_does_not_auto_activate(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/manual', [
            'plan_id' => $smart->id,
            'billing' => 'monthly',
            'phone' => '07701111111',
        ])->assertStatus(201)->assertJsonPath('payment.status', 'pending');

        $pay = Payment::where('user_id', $user->id)->firstOrFail();
        $this->assertSame('manual', $pay->method);
        $this->assertSame('pending', $pay->status);

        // A manual request is a REQUEST only — it must not auto-activate.
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_super_admin_rejecting_manual_payment_keeps_inactive(): void
    {
        $admin = User::create(['name' => 'Super', 'email' => 'reject_' . uniqid() . '@example.com', 'password' => bcrypt('password123'), 'role' => 'super_admin']);
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();

        $pay = Payment::create(['user_id' => $user->id, 'plan_id' => $smart->id, 'amount' => round(15 * 1500), 'currency' => 'IQD', 'method' => 'manual', 'status' => 'pending']);

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/manage/payments/{$pay->id}/decision", ['action' => 'reject'])
            ->assertOk()->assertJsonPath('payment.status', 'rejected');

        $pay->refresh();
        $this->assertSame('rejected', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_customer_cannot_approve_own_manual_payment(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = Payment::create(['user_id' => $user->id, 'plan_id' => $smart->id, 'amount' => round(15 * 1500), 'currency' => 'IQD', 'method' => 'manual', 'status' => 'pending']);

        $this->actingAs($user, 'sanctum')
            ->postJson("/api/admin/manage/payments/{$pay->id}/decision", ['action' => 'approve'])
            ->assertStatus(403);

        $pay->refresh();
        $this->assertSame('pending', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_support_admin_cannot_approve_manual_payment(): void
    {
        $support = User::create(['name' => 'Support', 'email' => 'support_' . uniqid() . '@example.com', 'password' => bcrypt('password123'), 'role' => 'support_admin']);
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = Payment::create(['user_id' => $user->id, 'plan_id' => $smart->id, 'amount' => round(15 * 1500), 'currency' => 'IQD', 'method' => 'manual', 'status' => 'pending']);

        // Read-only support role must not be able to approve (activate) a payment.
        $this->actingAs($support, 'sanctum')
            ->postJson("/api/admin/manage/payments/{$pay->id}/decision", ['action' => 'approve'])
            ->assertStatus(403);

        $pay->refresh();
        $this->assertSame('pending', $pay->status);
    }

    public function test_simulate_confirm_requires_explicit_flag_even_in_sandbox_env(): void
    {
        $user = $this->makePharmacy();
        $smart = Plan::where('slug', 'smart')->first();
        $pay = $this->makePendingGatewayPayment($user, $smart);

        config(['app.env' => 'testing']);
        config(['payments.simulate.enabled' => false]);

        // Sandbox env alone is NOT enough — the explicit PAYMENT_SIMULATE flag
        // must be on, otherwise the simulated path stays dead.
        $this->getJson('/api/payment/simulate/' . $pay->id)->assertStatus(404);

        $pay->refresh();
        $this->assertSame('pending', $pay->status);
        $sub = Subscription::where('user_id', $user->id)->latest('id')->firstOrFail();
        $this->assertNotSame($smart->id, $sub->plan_id);
    }

    public function test_manual_payment_validates_plan_and_billing(): void
    {
        $user = $this->makePharmacy();
        $inactive = Plan::create(['name' => 'معطلة', 'slug' => 'offmanual', 'price' => 9, 'monthly_price' => 9, 'duration_days' => 30, 'is_active' => false]);

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/manual', [
            'plan_id' => $inactive->id,
            'billing' => 'monthly',
        ])->assertStatus(422);

        $this->actingAs($user, 'sanctum')->postJson('/api/payment/manual', [
            'plan_id' => Plan::where('slug', 'basic')->first()->id,
            'billing' => 'weekly',
        ])->assertStatus(422);

        $this->assertDatabaseCount('payments', 0);
    }
}
