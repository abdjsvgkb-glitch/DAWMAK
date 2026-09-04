<?php

namespace App\Services\Payments;

use App\Models\Payment;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * ZainCash gateway provider (Iraq, IQD).
 *
 * Real flow: POST to ZainCash checkout endpoint with merchant_id / secret /
 * order/amount/currency, receive a payment URL; on callback verify with the
 * order id. Amounts are sent in IQD.
 *
 * When no merchant id/secret are configured (e.g. local/sandbox) and the
 * simulate flag is on, we short-circuit to a deterministic simulated payment
 * so the backend-verified lifecycle can be tested end to end.
 */
class ZainCashProvider implements PaymentProvider
{
    private array $config;

    public function __construct(array $config)
    {
        $this->config = $config;
    }

    public function name(): string
    {
        return 'zaincash';
    }

    public function createCheckout(Payment $payment): array
    {
        if ($this->isSimulated()) {
            return $this->simulateCheckout($payment);
        }

        $endpoint = $this->config['endpoint']
            ?: ($this->config['environment'] === 'production'
                ? 'https://api.zaincash.iq/transaction/init'
                : 'https://test.zaincash.iq/transaction/init');

        $payload = $this->buildPayload($payment);

        $response = Http::timeout(15)->asForm()->post($endpoint, $payload);

        if (!$response->successful()) {
            Log::error('ZainCash checkout failed', [
                'status' => $response->status(),
                'body' => $response->body(),
                'payment_id' => $payment->id,
            ]);
            $payment->update(['status' => 'failed', 'notes' => 'فشل إنشاء جلسة الدفع لدى المزود']);
            throw new \RuntimeException('Payment gateway error');
        }

        $data = $response->json();
        $redirectUrl = $data['url'] ?? $data['paymentUrl'] ?? null;

        if (!$redirectUrl) {
            throw new \RuntimeException('No payment URL returned');
        }

        return [
            'provider' => $this->name(),
            'redirect_url' => $redirectUrl,
            'transaction_id' => $data['transaction_id'] ?? $data['id'] ?? null,
            'raw' => $data,
        ];
    }

    public function verify(Payment $payment, array $callback): string
    {
        if ($this->isSimulated()) {
            return $this->simulateVerify($payment, $callback);
        }
        return $this->inquiry($payment);
    }

    public function inquiry(Payment $payment): string
    {
        if ($this->isSimulated()) {
            // Deterministic local reconciliation: only a payment that was
            // already confirmed locally in the sandbox counts as paid.
            return $payment->status === 'paid' ? 'paid' : 'pending';
        }

        $endpoint = $this->config['endpoint']
            ?: ($this->config['environment'] === 'production'
                ? 'https://api.zaincash.iq/transaction/check'
                : 'https://test.zaincash.iq/transaction/check');

        $response = Http::timeout(15)->asForm()->post($endpoint, [
            'token' => $payment->transaction_id,
            'merchant_id' => $this->config['merchant_id'],
            'merchant_secret' => $this->config['merchant_secret'],
        ]);

        if (!$response->successful()) {
            throw new \RuntimeException('Payment gateway inquiry error');
        }

        $data = $response->json();
        $status = strtolower((string) ($data['status'] ?? ''));

        if ($status !== 'success' && $status !== 'paid' && $status !== 'authorized') {
            return match ($status) {
                'pending', 'processing' => 'pending',
                default => 'failed',
            };
        }

        // The provider says the transaction succeeded. We STILL re-validate the
        // payment identity + amount so a record can never be marked paid for a
        // different user/plan/billing or an unexpected charge.
        if (!$this->confirmIdentity($payment, $data)) {
            Log::warning('ZainCash inquiry identity/amount mismatch', [
                'payment_id' => $payment->id,
                'expected_amount' => $payment->amount,
                'gateway_amount' => $data['amount'] ?? $data['total'] ?? null,
                'gateway_currency' => $data['currency'] ?? null,
                'gateway_status' => $data['status'] ?? null,
            ]);
            return 'failed';
        }

        return 'paid';
    }

    /**
     * TRUE only when BOTH the environment is local/testing/development AND the
     * explicit PAYMENT_SIMULATE flag is enabled. In production this is ALWAYS
     * false, so the simulated checkout/verify path is unreachable and can never
     * activate a subscription.
     */
    private function isSimulated(): bool
    {
        $sim = (bool) ($this->config['simulate']['enabled'] ?? false);
        $env = strtolower((string) config('app.env', 'production'));
        $sandboxEnv = in_array($env, ['local', 'testing', 'development'], true);
        $missingCreds = ($this->config['merchant_id'] ?? '') === '' || ($this->config['merchant_secret'] ?? '') === '';

        return $sim && $sandboxEnv && $missingCreds;
    }

    /**
     * Verify the gateway confirmation actually corresponds to this payment:
     * same reference/order, same amount and same currency. Prevents a record
     * being marked paid by a mismatched or replayed transaction.
     */
    private function confirmIdentity(Payment $payment, array $data): bool
    {
        $reference = (string) ($data['order_id'] ?? $data['id'] ?? $data['token'] ?? '');
        if ($reference !== '' && $payment->transaction_id !== '' && strcasecmp($reference, (string) $payment->transaction_id) !== 0) {
            return false;
        }

        $gatewayAmount = $data['amount'] ?? $data['total'] ?? null;
        if ($gatewayAmount !== null && (float) $gatewayAmount != (float) $payment->amount) {
            return false;
        }

        $gatewayCurrency = strtoupper((string) ($data['currency'] ?? ''));
        if ($gatewayCurrency !== '' && $gatewayCurrency !== strtoupper((string) ($payment->currency ?: 'IQD'))) {
            return false;
        }

        return true;
    }

    private function buildPayload(Payment $payment): array
    {
        $orderId = $payment->transaction_id ?: (string) $payment->id;

        return [
            'amount' => (float) $payment->amount,
            'order_id' => $orderId,
            'merchant_id' => $this->config['merchant_id'],
            'merchant_secret' => $this->config['merchant_secret'],
            'currency' => $payment->currency ?: 'IQD',
            // ZainCash sends the customer's browser here after payment. This is
            // the backend's verify-return endpoint which confirms the payment
            // server-side, then 302-redirects the browser back into the DAWMAK
            // SPA. The customer is never parked on a raw backend page.
            'redirect_url' => $this->config['success_url'] ?? url('/api/payment/return/' . $payment->id),
            'order_description' => 'Subscription plan payment',
        ];
    }

    private function simulateCheckout(Payment $payment): array
    {
        $payment->update([
            'transaction_id' => $payment->transaction_id ?: ('SIM-' . Str::upper(Str::random(14))),
            'notes' => 'جلسة دفع محاكاة (ZainCash sandbox)',
        ]);

        // Simulated payment page INSIDE the DAWMAK SPA, never a backend URL.
        // The frontend simulation page calls the verify endpoint via AJAX and
        // then navigates to /subscription/payment/success, keeping the customer
        // on the frontend for the whole lifecycle.
        $base = rtrim((string) ($this->config['frontend_url'] ?: config('payments.frontend_url', 'http://localhost:5174')), '/');
        $redirect = $base . '/subscription/payment/simulate/' . $payment->id;

        return [
            'provider' => $this->name(),
            'redirect_url' => $redirect,
            'transaction_id' => $payment->transaction_id,
            'simulated' => true,
        ];
    }

    private function simulateVerify(Payment $payment, array $callback): string
    {
        $state = strtolower((string) ($callback['status'] ?? $callback['result'] ?? 'paid'));
        if (in_array($state, ['paid', 'success', 'authorized'], true)) {
            return 'paid';
        }
        if (in_array($state, ['failed', 'declined', 'cancelled', 'error', 'fail'], true)) {
            return 'failed';
        }
        return 'pending';
    }
}
