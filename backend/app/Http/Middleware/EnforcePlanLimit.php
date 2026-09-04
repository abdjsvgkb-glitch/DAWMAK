<?php

namespace App\Http\Middleware;

use App\Models\Warehouse;
use App\Services\AdminAuthorization;
use App\Services\PlanLimits;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enforce plan limits (max_products / max_warehouses / max_branches) on the
 * current plan of the authenticated user. The environment / route name carries
 * which resource is being created; limits always come from the DB plan, never
 * from the client.
 */
class EnforcePlanLimit
{
    /**
     * Map middleware parameters to the resource + count lookup.
     * Supported invocations:
     *   limit:products   -> count rows in products table for the user
     *   limit:warehouses -> count warehouses owned by the user
     *   limit:branches   -> count branches (is_main false OR all warehouses)
     * Pass the resource name as the middleware parameter, e.g. 'products'.
     */
    public function handle(Request $request, Closure $next, string $resource): Response
    {
        $user = $request->user();
        if (!$user) {
            return $next($request);
        }

        // Admins / support are not bound by end-user plan limits.
        if (AdminAuthorization::isAdmin($user)) {
            return $next($request);
        }

        $limit = PlanLimits::limitFor($user, 'max_' . $resource);

        // null means unlimited
        if ($limit === null || $limit < 0) {
            return $next($request);
        }

        $count = $this->currentCount($user, $resource);

        if ($count >= $limit) {
            return response()->json([
                'message' => 'وصلت إلى حد خطتك في ' . $this->label($resource) .
                    ' (' . $count . '/' . $limit . ') — قم بالترقية.',
                'error' => 'plan_limit_reached',
                'resource' => $resource,
                'count' => $count,
                'limit' => $limit,
            ], 403);
        }

        return $next($request);
    }

    private function currentCount($user, string $resource): int
    {
        switch ($resource) {
            case 'products':
                return (int) $user->products()->count();
            case 'users':
                // Accounts created by this owner (staff under parent_id).
                return (int) \App\Models\User::where('parent_id', $user->id)->count();
            case 'warehouses':
                return (int) \App\Models\Warehouse::where('user_id', $user->id)->count();
            case 'branches':
                return (int) \App\Models\Warehouse::where('user_id', $user->id)->count();
            default:
                return 0;
        }
    }

    private function label(string $resource): string
    {
        return match ($resource) {
            'products' => 'المنتجات',
            'users' => 'الموظفون',
            'warehouses' => 'المستودعات',
            'branches' => 'الفروع',
            default => ucfirst($resource),
        };
    }
}
