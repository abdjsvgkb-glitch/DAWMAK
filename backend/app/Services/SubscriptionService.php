<?php

namespace App\Services;

use App\Models\Subscription;
use App\Models\Plan;
use App\Models\User;
use App\Notifications\AppNotification;
use Illuminate\Support\Facades\DB;

/**
 * Single source of truth for subscription lifecycle mutations.
 * Every mutation is performed inside a DB transaction and writes an
 * audit log + user notification, satisfying the "no partial updates"
 * requirement.
 */
class SubscriptionService
{
    /**
     * Activate a brand new subscription for a user's plan.
     */
    public function activate(User $user, Plan $plan, int $durationDays, ?int $recordedById = null): Subscription
    {
        return DB::transaction(function () use ($user, $plan, $durationDays, $recordedById) {
            $startsAt = now()->startOfDay();
            $sub = Subscription::create([
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'starts_at' => $startsAt->toDateString(),
                'ends_at' => $startsAt->copy()->addDays(max(1, $durationDays))->toDateString(),
                'status' => 'active',
            ]);

            AuditLogger::log('subscription.activate', 'subscription', $sub->id, $plan->name, [
                'user_id' => $user->id,
                'plan_name' => $plan->name,
                'ends_at' => $sub->ends_at,
            ]);

            $user->notify(new AppNotification(
                'subscription_active',
                'تم تفعيل الاشتراك',
                'تم تفعيل اشتراك خطتك «' . $plan->name . '» حتى ' . $sub->ends_at->format('Y/m/d') . '.',
                '/subscription'
            ));

            return $sub->load('plan');
        });
    }

    /**
     * Extend an existing subscription by a given number of days, keeping plan.
     */
    public function extend(Subscription $subscription, int $days, int $daysLimit = 0): Subscription
    {
        return DB::transaction(function () use ($subscription, $days, $daysLimit) {
            $plan = $subscription->plan;
            $base = today();
            if ($subscription->ends_at && $subscription->ends_at->gte(today())) {
                $base = $subscription->ends_at->copy();
            }
            $maxDays = $daysLimit > 0 ? $daysLimit : $days;
            $newEnd = $base->copy()->addDays(max(1, $days));

            if ($maxDays > 0 && $newEnd->gt(today()->copy()->addDays($maxDays))) {
                $newEnd = today()->copy()->addDays($maxDays);
            }

            $subscription->update([
                'status' => 'active',
                'ends_at' => $newEnd->toDateString(),
            ]);

            AuditLogger::log('subscription.extend', 'subscription', $subscription->id, $plan->name, [
                'user_id' => $subscription->user_id,
                'added_days' => $days,
                'ends_at' => $newEnd->toDateString(),
            ]);

            $subscription->user->notify(new AppNotification(
                'subscription_extended',
                'تم تمديد الاشتراك',
                'تم تمديد اشتراكك (' . $plan->name . ') حتى ' . $newEnd->format('Y/m/d') . '.',
                '/subscription'
            ));

            return $subscription->fresh(['plan', 'user']);
        });
    }

    /**
     * Change the plan of an existing subscription, rolling forward ends_at
     * from today (a fresh billing period for the new plan).
     */
    public function changePlan(Subscription $subscription, Plan $newPlan): Subscription
    {
        return DB::transaction(function () use ($subscription, $newPlan) {
            $oldPlan = $subscription->plan;
            $duration = $newPlan->duration_days > 0 ? $newPlan->duration_days : 30;
            $startsAt = now()->startOfDay();
            $newEnd = $startsAt->copy()->addDays($duration);

            $subscription->update([
                'plan_id' => $newPlan->id,
                'status' => 'active',
                'starts_at' => $startsAt->toDateString(),
                'ends_at' => $newEnd->toDateString(),
            ]);

            AuditLogger::log('subscription.change_plan', 'subscription', $subscription->id, $newPlan->name, [
                'user_id' => $subscription->user_id,
                'from_plan' => $oldPlan?->name,
                'to_plan' => $newPlan->name,
                'ends_at' => $newEnd->toDateString(),
            ]);

            $subscription->user->notify(new AppNotification(
                'plan_changed',
                'تم تغيير خطتك',
                'تم تغيير باقتك من «' . $oldPlan?->name . '» إلى «' . $newPlan->name . '».',
                '/subscription'
            ));

            return $subscription->fresh(['plan', 'user']);
        });
    }

    public function cancel(Subscription $subscription): Subscription
    {
        return DB::transaction(function () use ($subscription) {
            $subscription->update(['status' => 'cancelled']);

            AuditLogger::log('subscription.cancel', 'subscription', $subscription->id, $subscription->plan?->name, [
                'user_id' => $subscription->user_id,
            ]);

            return $subscription->fresh(['plan', 'user']);
        });
    }

    public function suspend(Subscription $subscription): Subscription
    {
        return DB::transaction(function () use ($subscription) {
            $subscription->update(['status' => 'suspended']);

            AuditLogger::log('subscription.suspend', 'subscription', $subscription->id, $subscription->plan?->name, [
                'user_id' => $subscription->user_id,
            ]);

            return $subscription->fresh(['plan', 'user']);
        });
    }

    public function reactivate(Subscription $subscription): Subscription
    {
        return DB::transaction(function () use ($subscription) {
            $plan = $subscription->plan;
            $duration = $plan && $plan->duration_days > 0 ? $plan->duration_days : 30;
            $newEnd = today()->addDays($duration);
            $subscription->update([
                'status' => 'active',
                'ends_at' => $newEnd->toDateString(),
            ]);

            AuditLogger::log('subscription.reactivate', 'subscription', $subscription->id, $plan?->name, [
                'user_id' => $subscription->user_id,
                'ends_at' => $newEnd->toDateString(),
            ]);

            $subscription->user->notify(new AppNotification(
                'subscription_active',
                'أُعيد تفعيل اشتراكك',
                'أُعيد تفعيل اشتراكك (' . $plan?->name . ') حتى ' . $newEnd->format('Y/m/d') . '.',
                '/subscription'
            ));

            return $subscription->fresh(['plan', 'user']);
        });
    }

    /**
     * Reset ownership: keep plan, start a fresh period from today.
     */
    public function reset(Subscription $subscription, ?int $days = null): Subscription
    {
        return DB::transaction(function () use ($subscription, $days) {
            $plan = $subscription->plan;
            $duration = $days ?: ($plan && $plan->duration_days > 0 ? $plan->duration_days : 30);
            $startsAt = now()->startOfDay();
            $newEnd = $startsAt->copy()->addDays($duration);

            $subscription->update([
                'status' => 'active',
                'starts_at' => $startsAt->toDateString(),
                'ends_at' => $newEnd->toDateString(),
            ]);

            AuditLogger::log('subscription.reset', 'subscription', $subscription->id, $plan?->name, [
                'user_id' => $subscription->user_id,
                'ends_at' => $newEnd->toDateString(),
            ]);

            return $subscription->fresh(['plan', 'user']);
        });
    }

    /**
     * Computed subscription status from the backend.
     */
    public static function statusOf(Subscription $subscription): array
    {
        $status = (string) $subscription->status;
        $endsAt = $subscription->ends_at;
        $today = today();

        if ($status === 'active') {
            if ($endsAt && $endsAt->lt($today)) {
                $status = 'expired';
            } elseif ($endsAt && $endsAt->lte($today->copy()->addDays(7))) {
                $status = 'expiring_soon';
            }
        }

        return [
            'status' => $status,
            'ends_at' => $endsAt ? $endsAt->toDateString() : null,
            'days_remaining' => $endsAt ? (int) $today->diffInDays($endsAt, false) : null,
        ];
    }

    /**
     * Return the current (latest) subscription for a user.
     */
    public static function latestFor(?User $user): ?Subscription
    {
        if (!$user) {
            return null;
        }
        return $user->subscriptions()->with('plan')->latest('id')->first();
    }

    /**
     * True when the user currently holds an active, non-expired subscription.
     */
    public static function isActive(?User $user): bool
    {
        $sub = self::latestFor($user);
        if (!$sub || $sub->status !== 'active' || !$sub->ends_at) {
            return false;
        }
        return !$sub->ends_at->lt(today());
    }

    /**
     * Resolve the canonical feature map for a user's current plan.
     * Resolves live from active subscription -> plan -> plan.features (no cache),
     * so a Super Admin plan change applies immediately to every subscribed user.
     *
     * @return array<string,bool>
     */
    public static function featuresFor(?User $user): array
    {
        $plan = self::latestFor($user)?->plan;
        return $plan ? $plan->normalizedFeatures() : [];
    }

    /**
     * Whether the user's current plan grants a canonical feature.
     * Users with no active subscription, or a plan that does not enable the
     * feature, are denied.
     */
    public static function hasFeature(?User $user, string $key): bool
    {
        if (!$user) {
            return false;
        }
        $sub = self::latestFor($user);
        if (!$sub || $sub->status !== 'active' || !$sub->ends_at || $sub->ends_at->lt(today())) {
            return false;
        }
        return $sub->plan?->hasFeature($key) ?? false;
    }
}
