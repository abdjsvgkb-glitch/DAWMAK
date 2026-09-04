<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use App\Services\SubscriptionService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Central subscription guard. Attach to protected premium routes.
 *
 * - Admins are always allowed.
 * - Users with no active (non-expired) subscription get a clear 403.
 * - Optionally enforce a plan limit (e.g. 'max_products') by passing a
 *   comma-separated capability + resource count via route parameter or
 *   middleware parameters (config-based, never hardcoded in the frontend).
 */
class CheckSubscription
{
    public function handle(Request $request, Closure $next, ?string $limitParam = null, ?string $resourceCount = null): Response
    {
        $user = $request->user();

        if ($user && AdminAuthorization::isAdmin($user)) {
            return $next($request);
        }

        // Store (متجر) business type uses free functionality without a
        // subscription; it is not gated here.
        if ($user && $user->effectiveAccountType() === 'store') {
            return $next($request);
        }

        if (!SubscriptionService::isActive($user)) {
            return response()->json([
                'message' => 'اشتراكك غير نشط — فعّل باقة أو جدّده من صفحة الاشتراك.',
                'code' => 'SUBSCRIPTION_EXPIRED',
            ], 403);
        }

        // Optional plan-limit enforcement.
        if ($limitParam && $user) {
            $sub = SubscriptionService::latestFor($user);
            $limit = $sub?->plan->{$limitParam} ?? null;
            if ($limit !== null && $limit > 0) {
                $count = is_numeric($resourceCount) ? (int) $resourceCount : 0;
                if ($count >= $limit) {
                    return response()->json([
                        'message' => "لقد بلغت الحد المسموح ({$limit}) من خطتك الحالية.",
                        'code' => 'PLAN_LIMIT_REACHED',
                        'limit' => $limit,
                    ], 403);
                }
            }
        }

        return $next($request);
    }
}
