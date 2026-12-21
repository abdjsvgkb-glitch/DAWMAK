<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsureSmartScanRole
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();

        if (!$user || !in_array($user->role, ['pharmacy', 'drug_store'], true)) {
            return response()->json(['message' => 'هذه الخدمة مخصصة لحسابات الصيدليات والمذاخر.'], 403);
        }

        return $next($request);
    }
}
