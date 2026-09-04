<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Plan-gated feature enforcement.
 *
 * The single source of truth is: active subscription -> plan -> plan.features.
 * Plan changes are resolved live (no caching), so a Super Admin edit applies
 * immediately to every subscribed customer.
 */
class FeatureEnforcementTest extends TestCase
{
    use RefreshDatabase;

    protected Plan $basic;
    protected Plan $smart;
    protected Plan $prime;

    protected function setUp(): void
    {
        parent::setUp();

        // Neutralise outbound AI providers so the AI endpoint uses the fast
        // local fallback (no real network calls in tests).
        config(['services.gemini.key' => null, 'services.openai.key' => null]);

        $this->basic = Plan::create([
            'name' => 'أساسية', 'slug' => 'basic', 'price' => 5, 'monthly_price' => 5,
            'duration_days' => 30, 'max_products' => 1000, 'is_active' => true,
            'features' => ['ai_assistant' => false, 'ocr' => false],
        ]);
        $this->smart = Plan::create([
            'name' => 'متقدمة', 'slug' => 'smart', 'price' => 15, 'monthly_price' => 15,
            'duration_days' => 30, 'max_products' => 5000, 'is_active' => true,
            'features' => ['ai_assistant' => true, 'ocr' => false],
        ]);
        $this->prime = Plan::create([
            'name' => 'بريميوم', 'slug' => 'prime', 'price' => 25, 'monthly_price' => 25,
            'duration_days' => 30, 'max_products' => 10000, 'is_active' => true,
            'features' => ['ai_assistant' => true, 'ocr' => true],
        ]);
    }

    private function subscriber(Plan $plan, string $role = 'pharmacy'): User
    {
        $user = User::create([
            'name' => 'Customer ' . $plan->slug,
            'email' => uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => $role,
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

    private function aiRequest(User $user)
    {
        return $this->actingAs($user, 'sanctum')
            ->postJson('/api/ai/chat', ['message' => 'ما هي أدويتي المخزنة؟']);
    }

    /** 1) Basic without AI -> AI API blocked with FEATURE_NOT_AVAILABLE. */
    public function test_basic_plan_without_ai_is_rejected(): void
    {
        $this->aiRequest($this->subscriber($this->basic))
            ->assertStatus(403)
            ->assertJson([
                'code' => 'FEATURE_NOT_AVAILABLE',
                'message' => 'هذه الميزة غير متاحة ضمن باقتك الحالية.',
            ]);
    }

    /** 2) Smart with AI -> AI API allowed. */
    public function test_smart_plan_with_ai_is_allowed(): void
    {
        $this->aiRequest($this->subscriber($this->smart))
            ->assertOk()
            ->assertJsonPath('success', true);
    }

    /** 3) Prime with AI -> AI API allowed. */
    public function test_prime_plan_with_ai_is_allowed(): void
    {
        $this->aiRequest($this->subscriber($this->prime))
            ->assertOk()
            ->assertJsonPath('success', true);
    }

    /** 5) User calls a blocked API directly -> 403. */
    public function test_user_calling_blocked_api_directly_gets_403(): void
    {
        // prime has ocr, basic does not.
        $user = $this->subscriber($this->basic);
        $this->actingAs($user, 'sanctum')->postJson('/api/ocr', ['file' => 'x'])
            ->assertStatus(403)
            ->assertJsonPath('code', 'FEATURE_NOT_AVAILABLE');
    }

    /** 6) Super Admin disables AI for Smart -> existing Smart customer immediately blocked. */
    public function test_disabling_ai_for_smart_immediately_blocks_existing_customer(): void
    {
        $customer = $this->subscriber($this->smart);
        $this->aiRequest($customer)->assertOk();

        $this->smart->update(['features' => ['ai_assistant' => false]]);

        $this->aiRequest($customer)->assertStatus(403)
            ->assertJsonPath('code', 'FEATURE_NOT_AVAILABLE');

        // Live resolution: the service reads the plan on demand.
        $this->assertFalse(\App\Services\SubscriptionService::hasFeature($customer, 'ai_assistant'));
        $features = $customer->activeSubscription()->first()?->plan->normalizedFeatures();
        $this->assertFalse($features['ai_assistant']);
        $this->assertFalse($features['ocr']);
        $this->assertTrue($features['pos']);
    }

    /** 7) Super Admin re-enables AI for Smart -> access restored. */
    public function test_reenabling_ai_for_smart_restores_access(): void
    {
        $customer = $this->subscriber($this->smart);

        $this->smart->update(['features' => ['ai_assistant' => false]]);
        $this->aiRequest($customer)->assertStatus(403);

        $this->smart->update(['features' => ['ai_assistant' => true]]);
        $this->aiRequest($customer)->assertOk()
            ->assertJsonPath('success', true);
    }

    /** 12a) legacy "ai" key maps to ai_assistant so old plans keep their intent. */
    public function test_legacy_ai_feature_key_is_supported(): void
    {
        $plan = Plan::create([
            'name' => 'قديمة', 'price' => 9, 'monthly_price' => 9,
            'duration_days' => 30, 'is_active' => true,
            'features' => ['ai' => true],
        ]);
        $this->assertTrue($plan->hasFeature('ai_assistant'));
    }

    /** 8) Unauthorized (non-admin) customer cannot modify plan features. */
    public function test_regular_customer_cannot_modify_plan_features(): void
    {
        $customer = $this->subscriber($this->smart);
        $this->actingAs($customer, 'sanctum')
            ->putJson("/api/admin/plans/{$this->smart->id}", ['name' => 'Hacked', 'price' => 1, 'duration_days' => 1, 'features' => ['ai_assistant' => true]])
            ->assertStatus(403);

        $this->assertTrue(\App\Models\Plan::find($this->smart->id)->hasFeature('ai_assistant'));
    }

    /** 9) Support Admin is read-only and cannot modify plan features. */
    public function test_support_admin_cannot_modify_plan_features(): void
    {
        $support = User::create([
            'name' => 'Support', 'email' => 'support@example.com',
            'password' => bcrypt('password123'), 'role' => 'support_admin',
        ]);

        $this->actingAs($support, 'sanctum')
            ->putJson("/api/admin/manage/plans/{$this->smart->id}", ['name' => 'Touched', 'features' => ['ai_assistant' => false]])
            ->assertStatus(403);

        $this->assertTrue(\App\Models\Plan::find($this->smart->id)->hasFeature('ai_assistant'));
    }

    /** 10) Super Admin can persist a feature configuration. */
    public function test_super_admin_can_update_plan_features(): void
    {
        $admin = User::create([
            'name' => 'Super', 'email' => 'super@example.com',
            'password' => bcrypt('password123'), 'role' => 'super_admin',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->putJson("/api/admin/manage/plans/{$this->smart->id}", [
                'name' => 'متقدمة', 'features' => ['ai_assistant' => false],
            ])
            ->assertOk();

        $this->assertFalse(\App\Models\Plan::find($this->smart->id)->hasFeature('ai_assistant'));
    }

    /** 10b) Existing subscription/payment functionality remains working. */
    public function test_subscription_and_payment_flow_remains_working(): void
    {
        $user = $this->subscriber($this->smart);

        // subscription/my still returns the plan and normalized features.
        $this->actingAs($user, 'sanctum')->getJson('/api/subscription/my')
            ->assertOk()
            ->assertJsonPath('features.ai_assistant', true)
            ->assertJsonPath('subscription.plan.slug', 'smart');

        // plans listing still works (public plans endpoint).
        $this->actingAs($user, 'sanctum')->getJson('/api/subscription/plans')
            ->assertOk()
            ->assertJsonCount(3);
    }
}
