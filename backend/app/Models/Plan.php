<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Plan extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'description',
        'price',
        'monthly_price',
        'yearly_price',
        'drug_store_monthly_price',
        'drug_store_yearly_price',
        'duration_days',
        'max_products',
        'max_users',
        'max_branches',
        'max_warehouses',
        'features',
        'limits',
        'is_trial',
        'is_active',
        'deactivated_at',
    ];

    protected $casts = [
        'price' => 'float',
        'monthly_price' => 'float',
        'yearly_price' => 'float',
        'drug_store_monthly_price' => 'float',
        'drug_store_yearly_price' => 'float',
        'features' => 'array',
        'limits' => 'array',
        'is_trial' => 'boolean',
        'is_active' => 'boolean',
        'deactivated_at' => 'datetime',
    ];

    /**
     * Registry label for a feature key.
     */
    public static function featureLabel(string $key): string
    {
        return (string) config("features.{$key}.label", $key);
    }

    /**
     * Normalize the stored feature map onto the canonical feature registry,
     * applying the registry default for every known key and mapping legacy keys.
     *
     * @return array<string,bool> canonical key => enabled
     */
    public function normalizedFeatures(): array
    {
        $stored = is_array($this->features) ? $this->features : [];
        $features = [];

        foreach (config('features', []) as $key => $definition) {
            $value = array_key_exists($key, $stored)
                ? (bool) $stored[$key]
                : (bool) ($definition['default'] ?? false);

            // Legacy alias fallback (e.g. old "ai" => "ai_assistant").
            if (!$value && !empty($definition['legacy'])) {
                foreach ((array) $definition['legacy'] as $legacy) {
                    if (array_key_exists($legacy, $stored) && (bool) $stored[$legacy]) {
                        $value = true;
                        break;
                    }
                }
            }

            $features[$key] = $value;
        }

        return $features;
    }

    /**
     * Whether the plan grants a canonical feature.
     */
    public function hasFeature(string $key): bool
    {
        $normalized = $this->normalizedFeatures();
        return (bool) ($normalized[$key] ?? false);
    }


    /**
     * Do not allow destructive deletion when the plan is referenced.
     * Instead soft-deactivate it. Returns true if deactivated.
     */
    public function safeDeactivate(): void
    {
        $this->update([
            'is_active' => false,
            'deactivated_at' => now(),
        ]);
    }

    /**
     * Default advertised price for display purposes.
     */
    public function displayPrice(): float
    {
        return (float) ($this->monthly_price ?? $this->price ?? 0);
    }

    /**
     * The relevant monthly price for a business/account type.
     *
     * `monthly_price` is the PHARMACY price. A Drug Store (المذخر) uses
     * `drug_store_monthly_price` when set, otherwise falls back to the
     * pharmacy price so un-configured plans keep working.
     */
    public function monthlyPriceFor(?string $accountType): float
    {
        if ($accountType === 'drug_store') {
            return (float) ($this->drug_store_monthly_price ?? $this->monthly_price ?? $this->price ?? 0);
        }
        return (float) ($this->monthly_price ?? $this->price ?? 0);
    }

    /**
     * The effective yearly price for a business/account type.
     *
     * Preserves the existing business rule: use the configured yearly price
     * when present, otherwise apply the 20% annual discount
     * (monthly * 12 * 0.80). Applied per account type.
     */
    public function yearlyPriceFor(?string $accountType): float
    {
        $monthly = $this->monthlyPriceFor($accountType);
        $yearly = $accountType === 'drug_store'
            ? $this->drug_store_yearly_price
            : $this->yearly_price;

        if ($yearly !== null) {
            return (float) $yearly;
        }
        return $monthly * 12 * 0.80;
    }

    /**
     * Resolve the chargeable amount (in the plan's native USD price unit) for
     * a given business/account type and billing period.
     */
    public function priceFor(?string $accountType, string $billing = 'monthly'): float
    {
        return $billing === 'yearly'
            ? $this->yearlyPriceFor($accountType)
            : $this->monthlyPriceFor($accountType);
    }

    /**
     * Convenience to read both price sets, used by the plans API and admin.
     */
    public function pricingOverview(): array
    {
        return [
            'pharmacy' => [
                'monthly' => $this->monthlyPriceFor('pharmacy'),
                'yearly' => $this->yearlyPriceFor('pharmacy'),
            ],
            'drug_store' => [
                'monthly' => $this->monthlyPriceFor('drug_store'),
                'yearly' => $this->yearlyPriceFor('drug_store'),
            ],
        ];
    }

    public function subscriptions()
    {
        return $this->hasMany(Subscription::class);
    }

    public function activationCodes()
    {
        return $this->hasMany(ActivationCode::class);
    }

    public function payments()
    {
        return $this->hasMany(Payment::class);
    }
}
