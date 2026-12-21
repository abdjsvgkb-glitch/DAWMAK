<?php

namespace App\Services;

use App\Models\User;

/**
 * Centralised admin authorization.
 *
 * Role hierarchy:
 *  - super_admin  -> full control (accounts, subscriptions, plans, payments,
 *                    upgrades, suspension, logs, settings, impersonation)
 *  - admin        -> legacy full control (kept for backward compatibility)
 *  - support_admin-> read-mostly support role (no destructive/financial actions,
 *                    no impersonation, no plan/payment/setting changes)
 *
 * Only users with one of these roles can reach the admin area at all.
 */
class AdminAuthorization
{
    public const FULL = ['super_admin', 'admin'];

    public static function isAdmin(?User $user): bool
    {
        return $user && in_array($user->role, ['super_admin', 'admin', 'support_admin'], true);
    }

    public static function isFullAdmin(?User $user): bool
    {
        return $user && in_array($user->role, self::FULL, true);
    }

    public static function isSupportAdmin(?User $user): bool
    {
        return $user && $user->role === 'support_admin';
    }

    public static function isSuperAdmin(?User $user): bool
    {
        return $user && $user->role === 'super_admin';
    }

    /**
     * Resolve from the request's authenticated user.
     */
    public static function resolve(): ?User
    {
        $user = auth()->user() ?: request()->user();
        return $user instanceof User ? $user : $user;
    }

    /**
     * Guard used by non-controller places (helpers). Returns true if allowed.
     */
    public static function can(?User $user, string $capability): bool
    {
        if (!self::isAdmin($user)) {
            return false;
        }
        if (self::isFullAdmin($user)) {
            return true;
        }
        // support_admin allowed capabilities
        $supportAllowed = [
            'view.users',
            'view.user_usage',
            'view.user_subscriptions',
            'view.notifications',
            'view.support',
            'reply.support',
        ];
        return in_array($capability, $supportAllowed, true);
    }

    public static function capabilities(?User $user): array
    {
        $admin = self::isAdmin($user);
        $full = self::isFullAdmin($user);

        return [
            'is_admin' => $admin,
            'is_full_admin' => $full,
            'view_users' => $admin,
            'view_user_usage' => $admin,
            'view_user_subscriptions' => $admin,
            'view_subscriptions' => $full,
            'view_payments' => $full,
            'view_upgrade_requests' => $full,
            'view_support' => $admin,
            'reply_support' => $admin,
            'view_audit_log' => $full,
            'view_notifications' => $admin,
            'manage_users' => $full,
            'manage_plans' => $full,
            'manage_payments' => $full,
            'send_notifications' => $full,
            'manage_upgrades' => $full,
            'impersonate' => $full,
            'manage_settings' => $full,
            'manage_admins' => self::isSuperAdmin($user),
        ];
    }
}
