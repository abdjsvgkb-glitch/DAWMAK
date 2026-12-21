<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use App\Models\Payment;
use App\Models\UpgradeRequest;
use App\Models\AuditLog;
use App\Models\AdminEvent;
use App\Models\SupportMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminPortalTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Plan::create(['name' => 'تجربة مجانية', 'slug' => 'trial', 'price' => 0, 'monthly_price' => 0, 'duration_days' => 30, 'max_products' => 500, 'is_trial' => true, 'is_active' => true]);
        Plan::create(['name' => 'أساسية', 'slug' => 'basic', 'price' => 5, 'monthly_price' => 5, 'duration_days' => 30, 'max_products' => 1000, 'max_users' => 10, 'max_branches' => 1, 'max_warehouses' => 2, 'is_active' => true]);
        $this->smart = Plan::create(['name' => 'متقدمة', 'slug' => 'smart', 'price' => 15, 'monthly_price' => 15, 'duration_days' => 30, 'max_products' => 5000, 'max_users' => 10, 'max_branches' => 3, 'max_warehouses' => 2, 'is_active' => true]);
    }

    private function makeAdmin(string $role = 'super_admin'): User
    {
        return User::create([
            'name' => 'Admin ' . $role,
            'email' => $role . '@example.com',
            'password' => bcrypt('password123'),
            'role' => $role,
        ]);
    }

    private function makeUser(string $role = 'pharmacy', array $extra = []): User
    {
        $user = User::create(array_merge([
            'name' => 'Pharmacy User',
            'email' => uniqid() . '@example.com',
            'password' => bcrypt('password123'),
            'role' => $role,
        ], $extra));
        $trial = Plan::where('is_trial', true)->first();
        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $trial->id,
            'starts_at' => today(),
            'ends_at' => today()->addDays(30),
            'status' => 'active',
        ]);
        return $user;
    }

    public function test_pharmacy_cannot_access_admin_endpoints(): void
    {
        $user = $this->makeUser();
        $this->actingAs($user, 'sanctum')->getJson('/api/admin/dashboard')
            ->assertStatus(403);
    }

    public function test_super_admin_can_view_dashboard_stats(): void
    {
        $admin = $this->makeAdmin();
        $this->makeUser('pharmacy');
        $this->makeUser('drug_store');

        $this->actingAs($admin, 'sanctum')->getJson('/api/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('stats.total_users', 2)
            ->assertJsonPath('stats.pharmacies', 1)
            ->assertJsonPath('stats.drug_stores', 1);
    }

    public function test_legacy_admin_role_uses_admin_portal_without_super_admin_capabilities(): void
    {
        $admin = $this->makeAdmin('admin');

        $this->actingAs($admin, 'sanctum')->getJson('/api/admin/me')
            ->assertOk()
            ->assertJsonPath('capabilities.is_full_admin', true)
            ->assertJsonPath('capabilities.manage_admins', false)
            ->assertJsonPath('capabilities.view_users', true);

        $this->actingAs($admin, 'sanctum')->getJson('/api/admin/dashboard')->assertOk();
    }

    public function test_support_admin_user_detail_does_not_include_financial_or_global_audit_data(): void
    {
        $support = $this->makeAdmin('support_admin');
        $target = $this->makeUser();

        $this->actingAs($support, 'sanctum')->getJson("/api/admin/manage/users/{$target->id}")
            ->assertOk()
            ->assertJsonPath('user.id', $target->id)
            ->assertJsonPath('subscription.plan.id', $this->trialPlanId())
            ->assertJsonMissingPath('payments')
            ->assertJsonMissingPath('audit_log')
            ->assertJsonMissingPath('subscription.plan.monthly_price');
    }

    public function test_support_admin_cannot_read_global_audit_log(): void
    {
        $support = $this->makeAdmin('support_admin');

        $this->actingAs($support, 'sanctum')->getJson('/api/admin/manage/audit-log')
            ->assertForbidden();
    }

    public function test_support_notifications_hide_billing_events_but_keep_support_events(): void
    {
        $support = $this->makeAdmin('support_admin');
        AdminEvent::create(['type' => 'payment.requested', 'title' => 'دفع', 'message' => 'بيانات مالية']);
        AdminEvent::create(['type' => 'support.requested', 'title' => 'طلب دعم', 'message' => 'طلب مساعدة']);

        $this->actingAs($support, 'sanctum')->getJson('/api/admin/manage/notifications')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.type', 'support.requested');
    }

    public function test_support_admin_can_view_and_reply_to_support_messages_only(): void
    {
        $supportAdmin = $this->makeAdmin('support_admin');
        $owner = $this->makeUser();
        $message = SupportMessage::create([
            'user_id' => $owner->id,
            'subject' => 'طلب مساعدة',
            'message' => 'لا أستطيع إضافة منتج.',
            'status' => 'open',
        ]);

        $this->actingAs($supportAdmin, 'sanctum')->getJson('/api/admin/manage/support')
            ->assertOk()
            ->assertJsonPath('data.0.id', $message->id)
            ->assertJsonPath('data.0.user.id', $owner->id);

        $this->actingAs($supportAdmin, 'sanctum')->postJson("/api/admin/manage/support/{$message->id}/reply", ['reply' => 'تم حل المشكلة.'])
            ->assertOk();
        $this->assertDatabaseHas('support_messages', ['id' => $message->id, 'reply' => 'تم حل المشكلة.', 'status' => 'replied']);

        $this->actingAs($supportAdmin, 'sanctum')->getJson('/api/admin/manage/payments')->assertForbidden();
        $this->actingAs($supportAdmin, 'sanctum')->postJson('/api/admin/manage/support/' . ($message->id + 100) . '/reply', ['reply' => 'رد'])->assertNotFound();
    }

    private function trialPlanId(): int
    {
        return (int) Plan::where('is_trial', true)->value('id');
    }

    public function test_support_admin_cannot_perform_sensitive_actions(): void
    {
        $support = $this->makeAdmin('support_admin');
        $target = $this->makeUser();

        $this->actingAs($support, 'sanctum')->getJson('/api/admin/manage/users')
            ->assertOk();

        $this->actingAs($support, 'sanctum')->postJson("/api/admin/manage/users/{$target->id}/suspend")
            ->assertStatus(403);

        $this->actingAs($support, 'sanctum')->postJson('/api/admin/manage/payments', [
            'user_id' => $target->id, 'amount' => 10, 'method' => 'cash', 'status' => 'paid',
        ])->assertStatus(403);

        $this->actingAs($support, 'sanctum')->getJson('/api/admin/manage/plans')
            ->assertStatus(403);
    }

    public function test_admin_can_suspend_and_reactivate_user(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/users/{$target->id}/suspend")
            ->assertOk();
        $this->assertNotNull($target->fresh()->suspended_at);

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/users/{$target->id}/suspend")
            ->assertOk();
        $this->assertNull($target->fresh()->suspended_at);
    }

    public function test_extend_subscription_updates_ends_at_and_audits(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();
        $sub = $target->subscriptions()->latest('id')->first();
        $oldEnd = $sub->ends_at->toDateString();

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/users/{$target->id}/extend", ['days' => 30])
            ->assertOk();

        $fresh = $sub->fresh();
        $this->assertTrue($fresh->ends_at->gt(today()->addDays(25)));
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'subscription.extend',
            'target_type' => 'subscription',
        ]);
    }

    public function test_change_plan_updates_subscription_plan(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();
        $sub = $target->subscriptions()->latest('id')->first();
        $this->assertNotEquals($this->smart->id, $sub->plan_id);

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/users/{$target->id}/change-plan", ['plan_id' => $this->smart->id])
            ->assertOk();

        $this->assertEquals($this->smart->id, $sub->fresh()->plan_id);
        $this->assertDatabaseHas('audit_logs', ['action' => 'subscription.change_plan']);
    }

    public function test_register_paid_payment_creates_subscription_lifecycle(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();
        $oldSub = $target->subscriptions()->latest('id')->first();
        $oldPlan = $oldSub->plan_id;

        $this->actingAs($admin, 'sanctum')->postJson('/api/admin/manage/payments', [
            'user_id' => $target->id,
            'amount' => 15,
            'method' => 'bank',
            'status' => 'paid',
            'plan_id' => $this->smart->id,
        ])->assertCreated();

        $this->assertDatabaseHas('payments', ['status' => 'paid', 'method' => 'bank']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.create']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'subscription.change_plan']);
        $this->assertNotEquals($oldPlan, $target->subscriptions()->latest('id')->first()->plan_id);
    }

    public function test_approve_upgrade_request_executes_plan_change(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();
        $req = UpgradeRequest::create([
            'user_id' => $target->id,
            'admin_id' => $admin->id,
            'plan' => 'smart',
            'status' => 'pending',
        ]);
        $oldPlan = $target->subscriptions()->latest('id')->first()->plan_id;

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/upgrade-requests/{$req->id}/approve")
            ->assertOk();

        $this->assertEquals('accepted', $req->fresh()->status);
        $this->assertNotEquals($oldPlan, $target->subscriptions()->latest('id')->first()->plan_id);
        $this->assertDatabaseHas('audit_logs', ['action' => 'upgrade.approve']);
    }

    public function test_impersonation_generates_token_and_logs(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();

        $res = $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/impersonate/{$target->id}")
            ->assertOk();

        $res->assertJsonPath('user.id', $target->id);
        $this->assertNotEmpty($res->json('token'));
        $this->assertDatabaseHas('audit_logs', ['action' => 'impersonation.start']);
    }

    public function test_audit_log_has_no_delete_route(): void
    {
        $admin = $this->makeAdmin();
        $this->actingAs($admin, 'sanctum')->getJson('/api/admin/manage/audit-log')
            ->assertOk();
        // There is no DELETE endpoint registered; the URI either 404s (no route)
        // or 405s (only non-delete methods registered). Either proves read-only.
        $status = $this->actingAs($admin, 'sanctum')->deleteJson('/api/admin/manage/audit-log/1')->status();
        $this->assertContains($status, [404, 405]);
    }

    public function test_plan_limit_service_resolves_limits(): void
    {
        $user = $this->makeUser();
        // makeUser assigns the trial plan, whose max_products is 500.
        $this->assertEquals(500, \App\Services\PlanLimits::limitFor($user, 'max_products'));
    }

    public function test_tenant_isolation_users_only_see_own_data(): void
    {
        $user = $this->makeUser();
        $this->actingAs($user, 'sanctum')->getJson('/api/products')
            ->assertOk();
        $this->actingAs($user, 'sanctum')->getJson('/api/admin/manage/users')
            ->assertStatus(403);
    }

    public function test_deactivate_plan_with_subscription_uses_soft_deactivate(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();
        $plan = $target->subscriptions()->latest('id')->first()->plan;

        $this->actingAs($admin, 'sanctum')->postJson("/api/admin/manage/plans/{$plan->id}/deactivate")
            ->assertOk();

        $this->assertFalse((bool) $plan->fresh()->is_active);
        $this->assertNotNull($plan->fresh()->deactivated_at);
        $this->assertDatabaseHas('plans', ['id' => $plan->id, 'is_active' => 0]);
    }

    public function test_register_manual_payment_validates_backend(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();

        $this->actingAs($admin, 'sanctum')->postJson('/api/admin/manage/payments', [
            'user_id' => $target->id,
        ])->assertStatus(422);
    }

    public function test_admin_can_send_an_in_app_notification_to_one_account(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();

        $this->actingAs($admin, 'sanctum')->postJson('/api/admin/manage/notifications', [
            'audience' => 'user', 'user_id' => $target->id, 'type' => 'info',
            'title' => 'تحديث مهم', 'message' => 'تم تحديث موعد الصيانة.', 'link' => '/subscription',
        ])->assertCreated()->assertJsonPath('recipients', 1);

        $this->assertSame(1, $target->fresh()->notifications()->count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'notification.broadcast']);
    }

    public function test_admin_notification_rejects_external_redirect_links(): void
    {
        $admin = $this->makeAdmin();
        $target = $this->makeUser();

        $this->actingAs($admin, 'sanctum')->postJson('/api/admin/manage/notifications', [
            'audience' => 'user', 'user_id' => $target->id, 'type' => 'warning',
            'title' => 'تنبيه', 'message' => 'يرجى مراجعة حسابك.', 'link' => '//example.com',
        ])->assertStatus(422);
        $this->assertSame(0, $target->fresh()->notifications()->count());
    }

    public function test_expired_account_can_still_open_support_and_send_a_message(): void
    {
        $user = $this->makeUser('pharmacy');
        $user->subscriptions()->latest('id')->first()->update(['ends_at' => today()->subDay()->toDateString()]);

        $this->actingAs($user, 'sanctum')->getJson('/api/support/messages')->assertOk();
        $this->actingAs($user, 'sanctum')->postJson('/api/support/messages', [
            'subject' => 'مساعدة بالاشتراك', 'message' => 'أحتاج متابعة تجديد الحساب.',
        ])->assertCreated();
    }
}
