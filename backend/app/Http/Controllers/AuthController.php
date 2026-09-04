<?php

namespace App\Http\Controllers;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => 'required|string|min:8|confirmed',
            'role' => 'required|in:pharmacy,drug_store,store,صيدلية,مذخر,متجر',
            'account_type' => 'nullable|in:pharmacy,drug_store,store,صيدلية,مذخر,متجر',
        ]);

        $roleMap = [
            'صيدلية' => 'pharmacy',
            'مذخر' => 'drug_store',
            'متجر' => 'store',
        ];
        $role = $roleMap[$request->role] ?? $request->role;

        // The business/account type is persisted explicitly as the source of
        // truth. When not supplied (legacy clients) it is derived once from the
        // submitted role and then stored - never re-inferred afterwards and
        // never silently converted to pharmacy.
        $accountType = null;
        if ($request->filled('account_type')) {
            $accountType = $roleMap[$request->account_type] ?? $request->account_type;
        } elseif (in_array($role, ['pharmacy', 'drug_store', 'store'], true)) {
            $accountType = $role;
        }

        $user = User::create([
            'name' => $request->name,
            'email' => $request->email,
            'password' => Hash::make($request->password),
            'role' => $role,
            'account_type' => $accountType,
            'parent_id' => null,
        ]);

        $this->createTrialSubscription($user);

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
        ], 201);
    }

    private function createTrialSubscription(User $user): void
    {
        if ($user->role === 'admin') {
            return;
        }

        if ($user->subscriptions()->exists()) {
            return;
        }

        $trial = Plan::where('is_trial', true)->where('is_active', true)->first();

        if (!$trial) {
            return;
        }

        $startsAt = now()->startOfDay();

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $trial->id,
            'starts_at' => $startsAt->toDateString(),
            'ends_at' => $startsAt->copy()->addDays($trial->duration_days)->toDateString(),
            'status' => 'active',
        ]);
    }

    public function login(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required',
        ]);

        if (!Auth::attempt($request->only('email', 'password'))) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        $user = User::where('email', $request->email)->firstOrFail();

        if ($user->isSuspended()) {
            throw ValidationException::withMessages([
                'email' => ['حسابك موقوف — تواصل مع الإدارة.'],
            ]);
        }

        $this->createTrialSubscription($user);

        $user->last_login = now();
        $user->save();

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    public function profile(Request $request)
    {
        $user = $request->user();
        $plan = \App\Services\SubscriptionService::latestFor($user)?->plan;
        return response()->json([
            'user' => $user,
            'account_type' => $user->effectiveAccountType(),
            'account_type_label' => $user->accountTypeLabel(),
            'features' => $plan ? $plan->normalizedFeatures() : (object) [],
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logged out']);
    }

    public function updateStore(Request $request)
    {
        $request->validate([
            'store_name' => 'nullable|string|max:255',
            'store_color' => 'nullable|string|max:7',
            'min_order_amount' => 'nullable|numeric|min:0',
            'store_banner_url' => 'nullable|string|max:255',
        ]);

        $user = Auth::user();
        $user->update($request->only([
            'store_name',
            'store_color',
            'min_order_amount',
            'store_banner_url',
        ]));

        return response()->json($user);
    }

    public function upgradeToPharmacy(Request $request)
    {
        $request->validate([
            'phone' => 'required|string|min:10|max:15',
            'plan' => 'required|in:monthly,yearly',
        ]);

        $user = $request->user();

        if ($user->role !== 'store') {
            return response()->json(['message' => 'هذا الحساب ليس متجر'], 422);
        }

        $user->role = 'pharmacy';
        $user->phone = $request->phone;
        $user->save();

        return response()->json([
            'message' => 'تم الترقية إلى حساب صيدلية بنجاح',
            'user' => $user,
        ]);
    }
}
