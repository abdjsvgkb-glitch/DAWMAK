<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class LocationController extends Controller
{
    public function updateLocation(Request $request)
    {
        $request->validate([
            'lat' => 'required|numeric|between:-90,90',
            'lng' => 'required|numeric|between:-180,180',
        ]);

        $user = Auth::user();
        $user->update([
            'location_lat' => $request->lat,
            'location_lng' => $request->lng,
            'location_updated_at' => now(),
        ]);

        return response()->json(['success' => true]);
    }

    public function locations()
    {
        $authUser = Auth::user();
        $users = User::whereIn('role', ['captain', 'supplier', 'drug_store'])
            ->when($authUser && $authUser->role !== 'admin', function ($q) use ($authUser) {
                $q->where(function ($sub) use ($authUser) {
                    $sub->where('id', $authUser->id)
                        ->orWhere('parent_id', $authUser->id);
                });
            })
            ->whereNotNull('location_lat')
            ->whereNotNull('location_lng')
            ->orderByDesc('location_updated_at')
            ->get(['id', 'name', 'store_name', 'role', 'location_lat', 'location_lng', 'location_updated_at']);

        return response()->json($users);
    }
}
