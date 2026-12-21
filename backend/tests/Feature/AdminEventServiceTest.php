<?php

namespace Tests\Feature;

use App\Mail\AdminEventMail;
use App\Models\AdminEvent;
use App\Models\User;
use App\Services\AdminEventService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class AdminEventServiceTest extends TestCase
{
    use RefreshDatabase;

    public function test_event_is_recorded_and_email_delivery_is_tracked_when_enabled(): void
    {
        Mail::fake();
        config([
            'services.admin_alerts.enabled' => true,
            'services.admin_alerts.recipients' => ['owner@example.test'],
            'mail.default' => 'array',
            'queue.default' => 'database',
        ]);
        Queue::fake();

        $account = User::create([
            'name' => 'صيدلية اختبار',
            'email' => 'account@example.test',
            'password' => bcrypt('password123'),
            'role' => 'pharmacy',
        ]);

        $event = app(AdminEventService::class)->record(
            'account.registered',
            'حساب جديد',
            'تم تسجيل صيدلية اختبار.',
            $account,
            [],
            '/admin/users/' . $account->id,
        );

        $this->assertDatabaseHas('admin_events', [
            'id' => $event->id,
            'account_user_id' => $account->id,
            'email_status' => 'queued',
        ]);
        $this->assertDatabaseHas('admin_event_deliveries', [
            'admin_event_id' => $event->id,
            'recipient' => 'owner@example.test',
            'status' => 'queued',
        ]);
        Queue::assertPushed(\App\Jobs\SendAdminEventMail::class);
        (new \App\Jobs\SendAdminEventMail($event->deliveries()->first()->id))->handle();
        Mail::assertSent(AdminEventMail::class, fn ($mail) => $mail->event->id === $event->id);
        $this->assertSame('sent', $event->fresh()->email_status);
    }

    public function test_event_stays_in_the_admin_inbox_when_email_is_not_configured(): void
    {
        Mail::fake();
        config([
            'services.admin_alerts.enabled' => false,
            'services.admin_alerts.recipients' => [],
        ]);

        $event = app(AdminEventService::class)->record('account.registered', 'حساب جديد', 'تم تسجيل حساب.');

        $this->assertInstanceOf(AdminEvent::class, $event);
        $this->assertSame('skipped', $event->email_status);
        $this->assertDatabaseHas('admin_events', ['id' => $event->id, 'email_status' => 'skipped']);
        Mail::assertNothingOutgoing();
    }

    public function test_public_registration_creates_one_admin_event_for_the_new_account(): void
    {
        config(['services.admin_alerts.enabled' => false, 'services.admin_alerts.recipients' => []]);

        $response = $this->postJson('/api/register', [
            'name' => 'صيدلية جديدة',
            'email' => 'new-pharmacy@example.test',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'pharmacy',
        ]);

        $response->assertCreated();
        $account = User::where('email', 'new-pharmacy@example.test')->firstOrFail();
        $this->assertDatabaseHas('admin_events', [
            'type' => 'account.registered',
            'account_user_id' => $account->id,
        ]);
    }

    public function test_failed_email_job_is_not_reported_as_sent(): void
    {
        $event = app(AdminEventService::class)->record('account.registered', 'حساب جديد', 'حساب تجريبي.');
        $delivery = $event->deliveries()->create(['recipient' => 'owner@example.test', 'status' => 'queued']);
        $event->update(['email_status' => 'queued']);

        (new \App\Jobs\SendAdminEventMail($delivery->id))->failed(new \RuntimeException('SMTP unavailable'));

        $this->assertSame('failed', $delivery->fresh()->status);
        $this->assertSame('failed', $event->fresh()->email_status);
    }

    public function test_support_submission_notifies_management_and_records_an_event(): void
    {
        config(['services.admin_alerts.enabled' => false, 'services.admin_alerts.recipients' => []]);
        $owner = User::create(['name' => 'متجر جديد', 'email' => 'store-support@example.test', 'password' => bcrypt('password123'), 'role' => 'store']);
        $admin = User::create(['name' => 'مدير', 'email' => 'admin-support@example.test', 'password' => bcrypt('password123'), 'role' => 'admin']);
        $support = User::create(['name' => 'دعم', 'email' => 'support-support@example.test', 'password' => bcrypt('password123'), 'role' => 'support_admin']);

        $this->actingAs($owner, 'sanctum')->postJson('/api/support/messages', [
            'subject' => 'مشكلة دخول',
            'message' => 'تفاصيل المشكلة.',
        ])->assertCreated();

        $this->assertSame(1, $admin->fresh()->unreadNotifications()->count());
        $this->assertSame(1, $support->fresh()->unreadNotifications()->count());
        $this->assertDatabaseHas('admin_events', [
            'type' => 'support.requested',
            'account_user_id' => $owner->id,
        ]);
    }
}
