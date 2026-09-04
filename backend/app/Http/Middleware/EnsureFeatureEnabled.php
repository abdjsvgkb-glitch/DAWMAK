<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use App\Services\SubscriptionService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enforce a plan-gated feature for the authenticated user.
 *
 * Usage:  ->middleware('feature:ai_assistant')
 *         ->middleware(['feature:ai_assistant,ai_ocr'])  (any-of)
 *
 * - Admins / support are always allowed (they manage the platform).
 * - Users without an active subscription get the standard subscription message.
 * - Users whose current plan does not grant the feature receive a 403 with a
 *   stable machine-readable code (FEATURE_NOT_AVAILABLE) so the frontend can
 *   react cleanly.
 *
 * Access is resolved live from: active subscription -> plan -> plan.features,
 * so a Super Admin plan change is applied immediately (no caching).
 */
class EnsureFeatureEnabled
{
    public function handle(Request $request, Closure $next, string $features): Response
    {
        $user = $request->user();

        if ($user && AdminAuthorization::isAdmin($user)) {
            return $next($request);
        }

        // Store (متجر) business type uses free marketplace/store functionality
        // and is not gated by subscription or plan features.
        if ($user && $user->effectiveAccountType() === 'store') {
            return $next($request);
        }

        // If there is no active (non-expired) subscription, route normally
        // reports an expired/subscription issue regardless of the feature.
        if (!SubscriptionService::isActive($user)) {
            return response()->json([
                'message' => 'اشتراكك غير نشط — فعّل باقة أو جدّده من صفحة الاشتراك.',
                'code' => 'SUBSCRIPTION_EXPIRED',
            ], 403);
        }

        $wanted = array_values(array_filter(array_map('trim', explode(',', $features))));
        foreach ($wanted as $feature) {
            if (SubscriptionService::hasFeature($user, $feature)) {
                return $next($request);
            }
        }

        return response()->json([
            'message' => 'هذه الميزة غير متاحة ضمن باقتك الحالية.',
            'code' => 'FEATURE_NOT_AVAILABLE',
            'feature' => $wanted[0] ?? null,
        ], 403);
    }
}
