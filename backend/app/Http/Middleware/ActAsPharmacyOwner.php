<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/**
 * A pharmacy cashier works on the pharmacy owner's data, but only through
 * a short whitelist of POS endpoints; purchase cost and profit never leave
 * the server for a cashier. Everything else behaves as before.
 */
class ActAsPharmacyOwner
{
    private const POS = ['pharmacy/pos/inventory', 'pharmacy/pos/search', 'pharmacy/pos/barcode/*', 'pharmacy/pos/checkout',
        'pharmacy/search', 'pharmacy/alerts'];
    private const STOCK = ['pharmacy/inventory/add', 'pharmacy/inventory/available-products'];
    private const HIDDEN = ['cost_price', 'purchase_price', 'profit', 'profit_margin', 'total_cost'];

    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        $owner = ($user && $user->role === 'cashier' && $user->parent_id) ? $user->parent : null;

        if (!$owner || $owner->role !== 'pharmacy' || !$request->is('api/pharmacy/*')) {
            return $next($request);
        }

        $canAddStock = in_array('add_stock', (array) $user->permissions, true);
        $prefixed = fn (array $paths) => array_map(fn ($p) => 'api/' . $p, $paths);
        if (!$request->is(...$prefixed(self::POS)) && !($canAddStock && $request->is(...$prefixed(self::STOCK)))) {
            return response()->json(['message' => 'هذه الصلاحية غير متاحة لحساب الكاشير.'], 403);
        }

        Auth::guard('sanctum')->setUser($owner);
        $request->setUserResolver(fn () => $owner);

        $response = $next($request);
        if ($response instanceof \Illuminate\Http\JsonResponse) {
            $response->setData($this->strip(json_decode($response->getContent(), true)));
        }

        return $response;
    }

    private function strip($data)
    {
        if (!is_array($data)) {
            return $data;
        }
        $out = [];
        foreach ($data as $k => $v) {
            if (is_string($k) && in_array($k, self::HIDDEN, true)) {
                continue;
            }
            $out[$k] = $this->strip($v);
        }

        return $out;
    }
}
