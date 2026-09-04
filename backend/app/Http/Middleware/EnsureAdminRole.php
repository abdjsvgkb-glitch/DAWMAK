<?php

namespace App\Http\Middleware;

use App\Services\AdminAuthorization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAdminRole
{
    /**
     * Gate for the admin area. Accepts super_admin, admin and support_admin.
     * Finer-grained capabilities are enforced inside the controllers via
     * AdminAuthorization::isFullAdmin().
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!AdminAuthorization::isAdmin($user)) {
            return response()->json([
                'message' => 'هذه الخدمة مخصصة لمدير النظام فقط.',
            ], 403);
        }

        return $next($request);
    }
}
