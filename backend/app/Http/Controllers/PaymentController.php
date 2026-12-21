<?php

namespace App\Http\Controllers;

use App\Models\Payment;
use App\Models\Plan;
use App\Models\Setting;
use App\Models\Subscription;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Payments\PaymentProviderManager;
use App\Services\SubscriptionService;
use App\Services\AdminEventService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Online checkout + provider callback flow.
 *
 * MONEY RULE: the platform NEVER trusts a "payment succeeded" claim from the
 * client. The amount is always derived from the DB plan, and activation only
 * happens after the provider's own verification (webhook/inquiry).
 */
class PaymentController extends Controller
{
    public function __construct(
        private PaymentProviderManager $providers,
        private SubscriptionService $subscriptions,
    ) {
    }

    /**
     * Create a checkout session for the authenticated tenant.
     * Amount is computed server-side from the plan (in IQD); the client only
     * sends plan_id + billing period.
     */
    public function createCheckout(Request $request)
    {
        $data = $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'billing' => 'required|in:monthly,yearly',
        ]);

        $user = $request->user();
        $plan = Plan::where('id', $data['plan_id'])->where('is_active', true)->first();

        if (!$plan) {
            return response()->json(['message' => 'الباقة غير متاحة.'], 422);
        }

        $rate = (float) Setting::get('usd_to_iqd_rate', '1500');

        // The price is resolved server-side from the authenticated customer's
        // effective account type + plan + billing period. The client can never
        // influence the amount (a drug store cannot submit a pharmacy price).
        $accountType = $user->effectiveAccountType() ?? 'pharmacy';
        $baseUsd = $plan->priceFor($accountType, $data['billing']);

        $amount = (int) round($baseUsd * $rate);
        $currency = config('payments.currency', 'IQD');

        $payment = DB::transaction(function () use ($user, $plan, $data, $amount, $currency) {
            $p = Payment::create([
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'billing' => $data['billing'],
                'amount' => $amount,
                'currency' => $currency,
                'method' => 'gateway',
                'provider' => $this->providers->provider()->name(),
                'status' => 'pending',
                'notes' => 'دفع عبر بوابة (زين كاش) — دورة ' . ($data['billing'] === 'yearly' ? 'سنوية' : 'شهرية'),
            ]);

            AuditLogger::log('payment.checkout', 'payment', $p->id, $user->name, [
                'user_id' => $user->id,
                'plan' => $plan->name,
                'billing' => $data['billing'],
                'amount' => $amount,
                'currency' => $currency,
            ]);

            return $p;
        });

        try {
            $result = $this->providers->provider()->createCheckout($payment);
            if (!empty($result['transaction_id'])) {
                $payment->update(['transaction_id' => $result['transaction_id']]);
            }
            return response()->json([
                'redirect_url' => $result['redirect_url'],
                'transaction_id' => $payment->transaction_id,
                'payment' => $payment->fresh(),
                'provider' => $result['provider'],
            ], 201);
        } catch (\Throwable $e) {
            $payment->update(['status' => 'failed']);
            Log::error('Checkout failed', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);
            return response()->json(['message' => 'تعذر بدء جلسة الدفع، حاول لاحقاً.'], 502);
        }
    }

    /**
     * Manual payment REQUEST (fallback — NOT the primary method). The customer
     * submits their details; we create a pending 'manual' payment record and
     * notify every Super Admin. Super Admin then approves (which activates the
     * subscription through the existing service) or rejects via the existing
     * admin decision flow. The amount is always derived server-side from the
     * plan — never trusted from the client. No card data is ever collected.
     */
    public function manualRequest(Request $request)
    {
        $data = $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'billing' => 'required|in:monthly,yearly',
            'name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:40',
            'notes' => 'nullable|string|max:1000',
        ]);

        $user = $request->user();
        $plan = Plan::where('id', $data['plan_id'])->where('is_active', true)->first();
        if (!$plan) {
            return response()->json(['message' => 'الباقة غير متاحة.'], 422);
        }

        $rate = (float) Setting::get('usd_to_iqd_rate', '1500');

        // Amount is always resolved server-side from the authenticated
        // customer's effective account type + plan + billing period.
        $accountType = $user->effectiveAccountType() ?? 'pharmacy';
        $baseUsd = $plan->priceFor($accountType, $data['billing']);
        $amount = (int) round($baseUsd * $rate);

        $customerName = ($data['name'] ?? '') ?: $user->name;
        $customerPhone = ($data['phone'] ?? '') ?: $user->phone;

        $payment = DB::transaction(function () use ($user, $plan, $data, $amount, $customerName, $customerPhone) {
            $p = Payment::create([
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'billing' => $data['billing'],
                'amount' => $amount,
                'currency' => config('payments.currency', 'IQD'),
                'method' => 'manual',
                'provider' => null,
                'status' => 'pending',
                'notes' => trim(implode(" | ", array_filter([
                    'اسم مقدم الطلب: ' . $customerName,
                    'الهاتف: ' . $customerPhone,
                    ($data['notes'] ?? null) ? ('ملاحظات: ' . $data['notes']) : null,
                ]))),
            ]);

            AuditLogger::log('payment.manual_request', 'payment', $p->id, $user->name, [
                'user_id' => $user->id,
                'plan' => $plan->name,
                'billing' => $data['billing'],
                'amount' => $amount,
                'currency' => $p->currency,
            ]);

            $this->notifySuperAdmins($p, $plan, $user);

            return $p;
        });

        return response()->json([
            'message' => 'تم استلام طلبك، سنتواصل معك لتأكيد الدفع وتفعيل الاشتراك.',
            'payment' => $payment->fresh(),
        ], 201);
    }

    /**
     * Notify every Super Admin of a new manual payment request.
     */
    private function notifySuperAdmins(Payment $payment, Plan $plan, User $customer): void
    {
        $message = 'طلب من «' . $customer->name . '» للباقة «' . $plan->name . '» — ' . number_format($payment->amount) . ' ' . $payment->currency;
        User::whereIn('role', ['super_admin', 'admin', 'support_admin'])->get()->each(
            fn (User $admin) => $admin->notify(new \App\Notifications\AppNotification(
                'payment_request',
                'طلب دفع يدوي جديد',
                $message,
                '/admin/payments?status=pending',
            )),
        );

        app(AdminEventService::class)->record(
            'payment.requested',
            'طلب دفع يدوي جديد',
            $message,
            $customer,
            ['payment_id' => $payment->id, 'plan_id' => $plan->id, 'amount' => $payment->amount, 'currency' => $payment->currency],
            '/admin/payments?status=pending',
            'payment.requested:' . $payment->id,
        );
    }

    /**
     * Provider webhook/callback. PUBLIC (no auth) — the gateway calls us.
     * Status is always re-verified against the provider; we never trust the
     * incoming payload alone.
     */
    public function providerCallback(Request $request, $id)
    {
        $payment = Payment::with('user', 'plan')->find($id);
        if (!$payment) {
            return response()->json(['error' => 'not_found'], 404);
        }

        try {
            $state = $this->providers->provider()->verify($payment, $request->all());
        } catch (\Throwable $e) {
            Log::error('Payment verify error', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);
            return response()->json(['error' => 'verification_failed'], 502);
        }

        return DB::transaction(function () use ($payment, $state) {
            $payment = Payment::with('user', 'plan')->lockForUpdate()->findOrFail($payment->id);
            if ($state === 'paid' && !in_array($payment->status, ['paid', 'refunded'], true)) {
                $payment->update(['status' => 'paid', 'paid_at' => now()]);
                $this->activateForPayment($payment);
            } elseif ($state === 'failed' && $payment->status === 'pending') {
                $payment->update(['status' => 'failed']);
            }

            AuditLogger::log('payment.' . $state, 'payment', $payment->id, $payment->user?->name, [
                'user_id' => $payment->user_id,
                'amount' => $payment->amount,
                'state' => $state,
            ]);

            return response()->json(['status' => $state === 'paid' ? 'success' : $state]);
        });
    }

    /**
     * Let an authenticated tenant poll a payment's authoritative status.
     */
    public function status(Request $request, $id)
    {
        $user = $request->user();
        $payment = Payment::where('id', $id)->where('user_id', $user->id)->first();

        if (!$payment) {
            return response()->json(['message' => 'الدفعة غير موجودة.'], 404);
        }

        return response()->json([
            'status' => $payment->status,
            'amount' => $payment->amount,
            'currency' => $payment->currency,
            'billing' => $payment->billing,
            'plan_name' => $payment->plan?->name,
            'paid_at' => $payment->paid_at,
        ]);
    }

    /**
     * Simulated confirm endpoint (sandbox only). This is called via AJAX from
     * the DAWMAK "وضع تجريبي للدفع" page, so the customer's browser never
     * leaves the frontend. It dispatches a "paid" callback for the simulated
     * gateway so the backend-verified lifecycle is fully exercised, then
     * returns the authoritative state so the frontend can navigate to the
     * matching result page. No raw page/JSON is ever shown to the customer.
     */
    public function simulateConfirm(Request $request, $id)
    {
        $provider = $this->providers->provider();

        // SECURITY: the simulated payment path may ONLY run in an explicit
        // local/testing/development (sandbox) environment with the explicit
        // PAYMENT_SIMULATE flag enabled. In production this endpoint is dead and
        // the provider is never in simulated mode, so no subscription can ever be
        // activated through it.
        if (!$this->simulationEnabled()) {
            abort(404);
        }

        // Only allowed when the provider is simulated.
        if (!method_exists($provider, 'simulateCheckout')) {
            abort(404);
        }

        $payment = Payment::find($id);
        if (!$payment) {
            abort(404);
        }

        // IMPORTANT: a simulated "success" is itself proof of nothing. The
        // provider's simulated verify decides the state; the frontend success
        // page is just display. Here we only proceed when the sandbox explicitly
        // confirms the payment, exactly as a real gateway would.
        $state = $this->providers->provider()->verify($payment, $request->all());

        DB::transaction(function () use ($payment, $state) {
            if ($state === 'paid' && $payment->status !== 'paid') {
                $payment->update(['status' => 'paid', 'paid_at' => now()]);
                $this->activateForPayment($payment);
            } elseif ($state === 'failed' && $payment->status !== 'paid') {
                $payment->update(['status' => 'failed']);
            }
        });

        $payment->refresh();
        $status = $payment->status === 'paid' ? 'success' : ($payment->status === 'failed' ? 'failed' : 'pending');

        return response()->json(['status' => $status, 'payment_id' => $payment->id], 200);
    }

    /**
     * Simulation is allowed only when BOTH the environment is explicitly a
     * sandbox (local/testing/development) AND the PAYMENT_SIMULATE flag is on.
     * This is a single source of truth used by the controller guard.
     */
    private function simulationEnabled(): bool
    {
        $env = strtolower((string) config('app.env', 'production'));
        $sandbox = in_array($env, ['local', 'testing', 'development'], true);
        return $sandbox && (bool) config('payments.simulate.enabled', false);
    }

    /**
     * Frontend return endpoint. The gateway (ZainCash) sends the customer's
     * browser here after they attempt to pay. We re-verify the payment
     * server-side, then immediately 302-redirect the browser back into the
     * DAWMAK SPA's matching result page — the customer never sees this
     * backend URL as their final destination.
     */
    public function returnToApp(Request $request, $id)
    {
        $payment = Payment::find($id);
        if (!$payment) {
            return redirect()->away($this->frontendResult('failed'));
        }

        try {
            $state = $this->providers->provider()->verify($payment, $request->all());
        } catch (\Throwable $e) {
            Log::error('Payment return verify error', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);
            $state = 'pending';
        }

        DB::transaction(function () use ($payment, $state) {
            if ($state === 'paid' && $payment->status !== 'paid') {
                $payment->update(['status' => 'paid', 'paid_at' => now()]);
                $this->activateForPayment($payment);
            } elseif ($state === 'failed' && $payment->status !== 'paid') {
                $payment->update(['status' => 'failed']);
            }

            AuditLogger::log('payment.return_' . $state, 'payment', $payment->id, $payment->user?->name, [
                'user_id' => $payment->user_id,
                'amount' => $payment->amount,
                'state' => $state,
            ]);
        });

        return redirect()->away($this->frontendResult($state));
    }

    /**
     * Build the DAWMAK SPA result-page URL for a given payment state.
     */
    private function frontendResult(string $state): string
    {
        $base = rtrim((string) config('payments.frontend_url', 'http://localhost:5174'), '/');
        $outcome = match ($state) {
            'paid' => 'success',
            'pending' => 'pending',
            default => 'failed',
        };
        return $base . '/subscription/payment/' . $outcome;
    }

    /**
     * Apply a verified paid payment to the user's subscription.
     * Reuses the single lifecycle service (activate / extend / change plan).
     */
    private function activateForPayment(Payment $payment): void
    {
        $user = $payment->user;
        $plan = $payment->plan;

        if (!$plan) {
            $plan = Plan::where('is_trial', false)->where('is_active', true)->first() ?? Plan::first();
            if (!$plan) {
                return;
            }
        }

        $current = SubscriptionService::latestFor($user);
        $wasStore = $user->effectiveAccountType() === 'store';
        $periodDays = $payment->billing === 'yearly' ? 365 : ($plan->duration_days ?: 30);

        // This method runs ONLY after the backend has verified the payment as
        // paid. It is the single authoritative point where a Store account is
        // upgraded to a Pharmacy business type — the conversion is business-type
        // only (account_type + the pharmacy role the business type implies), and
        // is guaranteed to happen after the subscription is activated/paid, never
        // on a mere plan click and never before payment verification.
        if ($current && $current->status === 'active' && $current->plan_id === $plan->id) {
            $this->subscriptions->extend($current, $periodDays);
        } elseif ($current) {
            $this->subscriptions->changePlan($current, $plan, $periodDays);
        } else {
            $this->subscriptions->activate($user, $plan, $periodDays);
        }

        if ($wasStore) {
            $this->convertStoreToPharmacy($user, $plan);
        }
    }

    /**
     * Upgrade a Store (متجر) business type to Pharmacy (صيدلية) after a
     * verified, successful payment. Changes the BUSINESS TYPE (account_type)
     * and the business-type role — never any admin role.
     */
    private function convertStoreToPharmacy(User $user, Plan $plan): void
    {
        DB::transaction(function () use ($user, $plan) {
            $user->account_type = 'pharmacy';
            // The pharmacy business type is expressed as role='pharmacy'
            // elsewhere in the system; converting the business type updates it.
            // Only store->pharmacy conversion happens here (admin roles are
            // never touched because a store account is never an admin).
            if ($user->role === 'store') {
                $user->role = 'pharmacy';
            }
            $user->save();

            AuditLogger::log('account.convert_store_to_pharmacy', 'user', $user->id, $user->name, [
                'user_id' => $user->id,
                'from_type' => 'store',
                'to_type' => 'pharmacy',
                'plan' => $plan->name,
                'payment_id' => request()->route('id'),
            ]);

            $user->notify(new \App\Notifications\AppNotification(
                'account_upgraded',
                'تم ترقية حسابك إلى صيدلية',
                'تم تفعيل اشتراك «' . $plan->name . '» وترقية حسابك من متجر إلى صيدلية بنجاح.',
                '/dashboard'
            ));
        });
    }
}
