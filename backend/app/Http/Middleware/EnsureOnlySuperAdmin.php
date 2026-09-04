<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Strict Super-Admin gate. Admits ONLY super_admin accounts.
 * Used for the most sensitive operations (managing admin accounts, roles).
 * This is intentionally tighter than `super.admin`, which also admits legacy
 * `admin` accounts.
 */
class EnsureOnlySuperAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!AdminAuthorization::isSuperAdmin($request->user())) {
            return response()->json([
                'message' => 'هذه العملية لا يسمح بها إلا للمشرف العام.',
            ], 403);
        }

        return $next($request);
    }
}
