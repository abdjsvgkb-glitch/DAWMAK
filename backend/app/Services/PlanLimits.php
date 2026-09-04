<?php

namespace App\Services;

use App\Models\Plan;
use App\Models\User;

/**
 * Plan limit resolution. Limits come from the database (plans.limits /
 * max_* columns) and never from the frontend. Provides safe default caps
 * for legacy plans that predate the new admin fields.
 */
class PlanLimits
{
    public const DEFAULTS = [
        'max_products' => 1000,
        'max_users' => 10,
        'max_branches' => 1,
        'max_warehouses' => 2,
    ];

    /**
     * Resolve a limit for a user's current plan.
     *
     * @return int|null null means unlimited
     */
    public static function limitFor(User $user, string $key): ?int
    {
        $sub = SubscriptionService::latestFor($user);
        $plan = $sub?->plan;

        if (!$plan) {
            return self::DEFAULTS[$key] ?? null;
        }

        return self::limitOf($plan, $key);
    }

    public static function limitOf(Plan $plan, string $key): ?int
    {
        // Explicit unlimited sentinel.
        if (isset($plan->limits[$key]) && $plan->limits[$key] === -1) {
            return null;
        }

        if (isset($plan->limits[$key]) && is_numeric($plan->limits[$key])) {
            return (int) $plan->limits[$key];
        }

        $column = $key;
        if ($plan->getAttribute($column) !== null) {
            return (int) $plan->getAttribute($column);
        }

        // Built-in landmark plans keep their document values (slug-based match).
        $slug = strtolower(trim((string) $plan->slug));
        if ($slug === 'basic' || str_contains((string) $plan->name, 'أساس')) {
            return $key === 'max_products' ? 1000 : (self::DEFAULTS[$key] ?? null);
        }
        if ($slug === 'smart' || str_contains((string) $plan->name, 'متقد')) {
            return $key === 'max_products' ? 5000 : (self::DEFAULTS[$key] ?? null);
        }
        if ($plan->is_trial) {
            return self::DEFAULTS[$key] ?? null;
        }

        return null; // default to unlimited for custom/prime-style plans
    }
}
