<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsurePharmacyRole
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();

        if (!$user || $user->role !== 'pharmacy') {
            return response()->json(['message' => 'Unauthorized — هذه الخدمة مخصصة لحسابات الصيدلية.'], 403);
        }

        return $next($request);
    }
}
