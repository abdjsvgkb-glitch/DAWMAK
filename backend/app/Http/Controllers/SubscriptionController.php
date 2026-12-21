<?php

namespace App\Http\Controllers;

use App\Models\ActivationCode;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class SubscriptionController extends Controller
{
    public function plans()
    {
        $user = Auth::user();
        $accountType = $user?->effectiveAccountType() ?? 'pharmacy';

        // A Store (متجر) has no paid plan of its own; when it views Pharmacy
        // upgrade plans (ترقية المتجر إلى صيدلية) it is priced as a Pharmacy.
        $pricingType = $accountType === 'store' ? 'pharmacy' : $accountType;

        $plans = Plan::where('is_active', true)->get()->each(function ($plan) use ($accountType, $pricingType) {
            $plan->account_type = $accountType;
            // Effective prices are resolved server-side from the authenticated
            // customer's account type - never trusted from the frontend.
            $plan->effective_monthly_price = $plan->monthlyPriceFor($pricingType);
            $plan->effective_yearly_price = $plan->yearlyPriceFor($pricingType);
            $plan->effective_pricing_type = $pricingType;
            $plan->pricing = $plan->pricingOverview();
        });

        // Keep a bare plans array for backward compatibility with existing
        // consumers (admin plans / dashboard); account-type context is carried
        // on each plan via account_type / effective_pricing_type.
        return response()->json($plans->sortBy('effective_monthly_price')->values());
    }

    public function my()
    {
        $user = Auth::user();

        $subscription = $user->subscriptions()->with('plan')->latest('id')->first();

        return response()->json([
            'subscription' => $subscription,
            'suspended' => $user->isSuspended(),
            'features' => $subscription?->plan ? $subscription->plan->normalizedFeatures() : (object) [],
        ]);
    }

    public function activate(Request $request)
    {
        $request->validate([
            'code' => 'required|string|max:64',
        ]);

        $user = Auth::user();

        $code = ActivationCode::where('code', strtoupper(trim($request->code)))
            ->with('plan')
            ->first();

        if (!$code) {
            return response()->json([
                'message' => 'الكود غير صحيح.',
                'errors' => ['code' => ['الكود غير موجود.']],
            ], 422);
        }

        if ($code->used_at || $code->used_by) {
            return response()->json([
                'message' => 'الكود مستخدم مسبقاً.',
                'errors' => ['code' => ['هذا الكود استُخدم من قبل.']],
            ], 422);
        }

        if ($code->expires_at && $code->expires_at->isPast()) {
            return response()->json([
                'message' => 'الكود منتهي الصلاحية.',
                'errors' => ['code' => ['انتهت صلاحية هذا الكود.']],
            ], 422);
        }

        // Claim the code atomically: only one request can flip used_at.
        $subscription = \Illuminate\Support\Facades\DB::transaction(function () use ($code, $user) {
            $claimed = ActivationCode::whereKey($code->id)->whereNull('used_at')->whereNull('used_by')
                ->update(['used_by' => $user->id, 'used_at' => now()]);
            if (!$claimed) {
                return null;
            }
            $duration = $code->duration_days ?: $code->plan->duration_days;
            $startsAt = now()->startOfDay();

            return Subscription::create([
                'user_id' => $user->id,
                'plan_id' => $code->plan_id,
                'activation_code_id' => $code->id,
                'starts_at' => $startsAt->toDateString(),
                'ends_at' => $startsAt->copy()->addDays($duration)->toDateString(),
                'status' => 'active',
            ]);
        });

        if (!$subscription) {
            return response()->json(['message' => 'الكود مستخدم مسبقاً.'], 422);
        }

        return response()->json([
            'message' => 'تم تفعيل الاشتراك بنجاح.',
            'subscription' => $subscription->load('plan'),
        ], 201);
    }

    public function users(Request $request)
    {
        $query = User::with([
            'subscriptions' => fn ($q) => $q->with('plan')->latest('id')->take(1),
        ]);

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($role = $request->input('role')) {
            $query->where('role', $role);
        }

        $users = $query->orderBy('created_at', 'desc')->paginate(20);

        return response()->json($users);
    }

    public function toggleSuspend(Request $request, $id)
    {
        $user = User::findOrFail($id);

        if ($user->role === 'admin') {
            return response()->json(['message' => 'لا يمكن إيقاف حساب المدير.'], 422);
        }

        if ($user->isSuspended()) {
            $user->update(['suspended_at' => null]);
            return response()->json(['message' => "تم إعادة تفعيل حساب {$user->name}."]);
        }

        $user->update(['suspended_at' => now()]);
        return response()->json(['message' => "تم إيقاف حساب {$user->name}."]);
    }

    public function setSubscription(Request $request, $id)
    {
        $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'duration_days' => 'nullable|integer|min:1',
        ]);

        $user = User::findOrFail($id);
        $plan = Plan::findOrFail($request->plan_id);

        $duration = $request->input('duration_days') ?: $plan->duration_days;
        $startsAt = now()->startOfDay();

        $subscription = Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'activation_code_id' => null,
            'starts_at' => $startsAt->toDateString(),
            'ends_at' => $startsAt->copy()->addDays($duration)->toDateString(),
            'status' => 'active',
        ]);

        return response()->json([
            'message' => "تم تفعيل باقة «{$plan->name}» لحساب {$user->name}.",
            'subscription' => $subscription->load('plan'),
        ], 201);
    }

    public function generateCodes(Request $request)
    {
        $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'count' => 'required|integer|min:1|max:500',
            'duration_days' => 'nullable|integer|min:1',
        ]);

        $plan = Plan::findOrFail($request->plan_id);

        $codes = [];
        for ($i = 0; $i < $request->count; $i++) {
            $codes[] = ActivationCode::create([
                'code' => strtoupper(Str::random(12)),
                'plan_id' => $plan->id,
                'duration_days' => $request->input('duration_days') ?: $plan->duration_days,
                'created_by' => Auth::id(),
            ]);
        }

        return response()->json([
            'message' => "تم توليد {$request->count} أكواد.",
            'codes' => $codes,
        ], 201);
    }

    public function codes(Request $request)
    {
        $query = ActivationCode::with(['plan', 'user', 'creator']);

        if ($request->input('used') === '1') {
            $query->whereNotNull('used_at');
        } elseif ($request->input('used') === '0') {
            $query->whereNull('used_at');
        }

        $codes = $query->orderBy('created_at', 'desc')->paginate(20);

        return response()->json($codes);
    }

    public function updatePlan(Request $request, $id)
    {
        $plan = Plan::findOrFail($id);

        $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string|max:500',
            'price' => 'required|numeric|min:0',
            'duration_days' => 'required|integer|min:1',
            'max_products' => 'nullable|integer|min:0',
            'features' => 'nullable|array',
            'is_active' => 'nullable|boolean',
        ]);

        $plan->update([
            'name' => $request->name,
            'description' => $request->description ?? $plan->description,
            'price' => $request->price,
            'duration_days' => $request->duration_days,
            'max_products' => $request->max_products,
            'features' => $request->features ?? $plan->features,
            'is_active' => $request->input('is_active', $plan->is_active),
        ]);

        return response()->json([
            'message' => "تم تعديل باقة «{$plan->name}» بنجاح.",
            'plan' => $plan,
        ]);
    }

    public function createPlan(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string|max:500',
            'price' => 'required|numeric|min:0',
            'duration_days' => 'required|integer|min:1',
            'max_products' => 'nullable|integer|min:0',
            'features' => 'nullable|array',
            'is_trial' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
        ]);

        $plan = Plan::create([
            'name' => $request->name,
            'description' => $request->description ?? '',
            'price' => $request->price,
            'duration_days' => $request->duration_days,
            'max_products' => $request->max_products,
            'features' => $request->features ?? [],
            'is_trial' => $request->input('is_trial', false),
            'is_active' => $request->input('is_active', true),
        ]);

        return response()->json([
            'message' => "تم إنشاء باقة «{$plan->name}» بنجاح.",
            'plan' => $plan,
        ], 201);
    }

    public function deletePlan($id)
    {
        $plan = Plan::findOrFail($id);

        if ($plan->subscriptions()->exists()) {
            return response()->json(['message' => 'لا يمكن حذف باقة مرتبطة باشتراكات.'], 422);
        }

        $plan->activationCodes()->delete();
        $plan->delete();

        return response()->json(['message' => 'تم حذف الباقة بنجاح.']);
    }

    public function deleteCode($id)
    {
        $code = ActivationCode::findOrFail($id);

        if ($code->used_at) {
            return response()->json(['message' => 'لا يمكن حذف كود مستخدم.'], 422);
        }

        $code->delete();

        return response()->json(['message' => 'تم حذف الكود بنجاح.']);
    }
}
