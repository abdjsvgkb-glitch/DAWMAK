<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Restricts a route to full (Super) admins only — excludes support_admin.
 */
class EnsureSuperAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!AdminAuthorization::isFullAdmin($request->user())) {
            return response()->json([
                'message' => 'هذا الإجراء لا يسمح به لدور الدعم.',
            ], 403);
        }

        return $next($request);
    }
}
