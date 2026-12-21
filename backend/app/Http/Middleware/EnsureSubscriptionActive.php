<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureSubscriptionActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && AdminAuthorization::isAdmin($user)) {
            return $next($request);
        }

        // A Store (متجر) business type uses free marketplace/store functionality
        // and does NOT require a subscription. Only Pharmacy / Drug Store (/ and
        // other paying business types) are gated by an active subscription.
        if ($user && $user->effectiveAccountType() === 'store') {
            return $next($request);
        }

        $subscription = $user?->subscriptionOwner()->subscriptions()
            ->where('status', 'active')
            ->whereDate('ends_at', '>=', now()->toDateString())
            ->latest('id')
            ->first();

        if (!$subscription) {
            return response()->json([
                'message' => 'اشتراكك غير نشط — فعّل باقة من صفحة الاشتراك.',
            ], 403);
        }

        return $next($request);
    }
}
