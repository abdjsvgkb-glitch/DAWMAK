<?php

namespace App\Services\Payments;

/**
 * Resolves the active payment provider from configuration, so controllers
 * depend on the abstraction rather than a concrete gateway.
 */
class PaymentProviderManager
{
    private ?PaymentProvider $resolved = null;

    public function provider(?string $name = null): PaymentProvider
    {
        if ($this->resolved && $name === null) {
            return $this->resolved;
        }

        $driver = $name ?: config('payments.provider', 'zaincash');

        $provider = match ($driver) {
            'zaincash' => new ZainCashProvider([
                'merchant_id' => config('payments.zaincash.merchant_id', ''),
                'merchant_secret' => config('payments.zaincash.merchant_secret', ''),
                'environment' => config('payments.zaincash.environment', 'sandbox'),
                'endpoint' => config('payments.zaincash.endpoint'),
                'success_url' => config('payments.zaincash.success_url'),
                'fail_url' => config('payments.zaincash.fail_url'),
                'simulate' => ['enabled' => config('payments.simulate.enabled', true)],
                'frontend_url' => config('payments.frontend_url', 'http://localhost:5174'),
            ]),
            default => throw new \InvalidArgumentException("Unsupported payment provider: {$driver}"),
        };

        $this->resolved = $provider;

        return $provider;
    }
}
