<?php

namespace App\Services\Payments;

use App\Models\Payment;

/**
 * Contract every payment gateway must satisfy so the checkout lifecycle is
 * provider-agnostic. The key rule: activation is ALWAYS backend-verified by
 * the provider's own confirmation (inquiry), never trusted from the client.
 */
interface PaymentProvider
{
    /**
     * The canonical gateway name (e.g. 'zaincash').
     */
    public function name(): string;

    /**
     * Create a checkout/charge session for the given (persisted) payment.
     * Returns a redirect URL (and optional raw payload) the client can open.
     */
    public function createCheckout(Payment $payment): array;

    /**
     * Verify a callback/notification against the provider and return the
     * authoritative status: 'paid', 'pending' or 'failed'.
     */
    public function verify(Payment $payment, array $callback): string;

    /**
     * A lightweight sync check used to reconcile an existing payment's state
     * directly with the provider.
     */
    public function inquiry(Payment $payment): string;
}
