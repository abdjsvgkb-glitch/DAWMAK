<?php

namespace App\Http\Controllers;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use App\Services\AdminEventService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class AuthController extends Controller
{
    public function register(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'phone' => ['nullable', 'string', 'regex:/^07[0-9]{9}$/', 'unique:users,phone'],
            'password' => 'required|string|min:8|confirmed',
            'role' => 'required|in:pharmacy,drug_store,store,صيدلية,مذخر,متجر',
            'account_type' => 'nullable|in:pharmacy,drug_store,store,صيدلية,مذخر,متجر',
        ]);

        // When phone verification is enabled, a verified phone is mandatory.
        if (\App\Http\Controllers\OtpController::enabled()) {
            $phoneToVerify = trim((string) $request->input('phone', ''));
            if ($phoneToVerify === '' || !\Illuminate\Support\Facades\Cache::get("otp_verified:{$phoneToVerify}")) {
                return response()->json(['message' => 'يجب التحقق من رقم الهاتف أولاً.'], 422);
            }
            \Illuminate\Support\Facades\Cache::forget("otp_verified:{$phoneToVerify}");
        }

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
            'phone' => $request->filled('phone') ? trim($request->phone) : null,
            'password' => Hash::make($request->password),
            'role' => $role,
            'account_type' => $accountType,
            'parent_id' => null,
        ]);

        $this->createTrialSubscription($user);

        try {
            app(AdminEventService::class)->record(
                'account.registered',
                'حساب جديد',
                "تم تسجيل حساب {$user->name}.",
                $user,
                ['role' => $user->role, 'account_type' => $user->account_type],
                '/admin/users/' . $user->id,
                'account.registered:' . $user->id,
            );
        } catch (Throwable $exception) {
            Log::warning('Could not record new-account admin event', [
                'account_user_id' => $user->id,
                'exception' => $exception->getMessage(),
            ]);
        }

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
        $user = Auth::user();

        $request->validate([
            'store_name' => 'nullable|string|max:255',
            'business_address' => 'nullable|string|max:255',
            'default_profit_markup' => 'sometimes|numeric|min:0|max:500',
            'phone' => ['nullable', 'string', 'regex:/^07[0-9]{9}$/', 'unique:users,phone,' . $user->id],
            'store_color' => 'nullable|string|max:7',
            'min_order_amount' => 'nullable|numeric|min:0',
            'store_banner_url' => 'nullable|string|max:255',
        ]);

        if ($request->has('default_profit_markup') && ($user->role !== 'pharmacy' || $user->parent_id !== null)) {
            return response()->json(['message' => 'إعداد نسبة الربح متاح لمدير حساب الصيدلية فقط.'], 403);
        }

        $fields = $request->only([
            'store_name',
            'business_address',
            'phone',
            'store_color',
            'min_order_amount',
            'store_banner_url',
        ]);
        if ($request->has('default_profit_markup')) {
            $fields['default_profit_markup'] = $request->input('default_profit_markup');
        }
        $user->update($fields);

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

    public function forgotPassword(Request $request)
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255',
        ]);
        $email = strtolower(trim($validated['email']));

        // Same response whether or not the account exists (no email enumeration).
        $generic = [
            'success' => true,
            'message' => 'إذا كان البريد الإلكتروني مسجلاً لدينا، فقد أرسلنا إليه رمز استعادة كلمة المرور.',
        ];

        $user = User::whereRaw('LOWER(email) = ?', [$email])->first();
        if (!$user) {
            return response()->json($generic);
        }

        // One active code per email; at most one new code per minute.
        $recent = DB::table('password_reset_codes')
            ->where('email', $email)
            ->where('created_at', '>', now()->subMinute())
            ->exists();
        if ($recent) {
            return response()->json($generic);
        }

        $code = (string) random_int(100000, 999999);
        DB::table('password_reset_codes')->where('email', $email)->delete();
        DB::table('password_reset_codes')->insert([
            'email' => $email,
            'code_hash' => Hash::make($code),
            'attempts' => 0,
            'expires_at' => now()->addMinutes(15),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        try {
            \Illuminate\Support\Facades\Mail::raw(
                "رمز استعادة كلمة المرور في دومك: {$code}\nصالح لمدة 15 دقيقة. إذا لم تطلبه فتجاهل هذه الرسالة.",
                function ($m) use ($email) {
                    $m->to($email)->subject('رمز استعادة كلمة المرور - دومك');
                }
            );
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Password reset mail failed', ['error' => $e->getMessage()]);
        }

        return response()->json($generic);
    }

    public function resetPassword(Request $request)
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255',
            'code' => 'required|string|size:6',
            'password' => 'required|string|min:8|confirmed',
        ]);
        $email = strtolower(trim($validated['email']));
        $invalid = response()->json(['message' => 'الرمز غير صحيح أو منتهي الصلاحية.'], 422);

        return DB::transaction(function () use ($validated, $email, $invalid) {
            $row = DB::table('password_reset_codes')->where('email', $email)->lockForUpdate()->first();
            if (!$row || now()->greaterThan($row->expires_at) || $row->attempts >= 5) {
                return $invalid;
            }

            if (!Hash::check(trim($validated['code']), $row->code_hash)) {
                DB::table('password_reset_codes')->where('id', $row->id)->increment('attempts');
                return $invalid;
            }

            $user = User::whereRaw('LOWER(email) = ?', [$email])->first();
            if (!$user) {
                return $invalid;
            }

            $user->password = Hash::make($validated['password']);
            $user->save();
            $user->tokens()->delete(); // sign out every existing session
            DB::table('password_reset_codes')->where('email', $email)->delete();

            return response()->json(['success' => true, 'message' => 'تم تغيير كلمة المرور. سجّل الدخول من جديد.']);
        });
    }
}
