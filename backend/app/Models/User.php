<?php

namespace App\Models;

use App\Models\MarketplaceListing;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasFactory, Notifiable, HasApiTokens;

    protected $fillable = [
        'permissions',
        'name',
        'email',
        'password',
        'role',
        'account_type',
        'parent_id',
        'phone',
        'store_name',
        'business_address',
        'default_profit_markup',
        'store_color',
        'min_order_amount',
        'store_banner_url',
        'suspended_at',
        'last_login',
        'location_lat',
        'location_lng',
        'location_updated_at',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'permissions' => 'array',
        'email_verified_at' => 'datetime',
        'last_login' => 'datetime',
        'password' => 'hashed',
        'min_order_amount' => 'float',
        'default_profit_markup' => 'float',
        'location_lat' => 'float',
        'location_lng' => 'float',
    ];

    public function products()
    {
        return $this->hasMany(Product::class);
    }

    public function marketplaceListings()
    {
        return $this->hasMany(MarketplaceListing::class, 'makhkhir_id');
    }

    public function pharmacyOrders()
    {
        return $this->hasMany(Order::class, 'pharmacy_id');
    }

    public function drugStoreOrders()
    {
        return $this->hasMany(Order::class, 'drug_store_id');
    }

    public function supplierOrders()
    {
        return $this->hasMany(Order::class, 'supplier_id');
    }

    public function assignedTasks()
    {
        return $this->hasMany(Task::class, 'worker_id');
    }

    public function createdTasks()
    {
        return $this->hasMany(Task::class, 'admin_id');
    }

    public function deliveries()
    {
        return $this->hasMany(Delivery::class, 'driver_id');
    }

    public function subscriptions()
    {
        return $this->hasMany(Subscription::class);
    }

    public function activeSubscription()
    {
        return $this->hasOne(Subscription::class)->active()->latestOfMany();
    }

    public function isSuspended()
    {
        return $this->suspended_at !== null;
    }

    /** Staff (cashier/worker) use their employer's subscription and plan. */
    public function subscriptionOwner(): User
    {
        return in_array($this->role, ['cashier', 'worker'], true) && $this->parent_id && $this->parent
            ? $this->parent
            : $this;
    }

    public function parent()
    {
        return $this->belongsTo(User::class, 'parent_id');
    }

    public function subordinates()
    {
        return $this->hasMany(User::class, 'parent_id');
    }

    public function getRoleAttribute($value)
    {
        return $this->normalizeRole($value);
    }

    public function setRoleAttribute($value)
    {
        $this->attributes['role'] = $this->normalizeRole($value);
    }

    /**
     * The persisted, explicit business/account type. Normalised on read/write.
     */
    public function getAccountTypeAttribute($value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        return $this->normalizeAccountType($value);
    }

    public function setAccountTypeAttribute($value): void
    {
        $this->attributes['account_type'] = $this->normalizeAccountType($value);
    }

    /**
     * Normalise a business/account type to a canonical value, else null.
     * Accepted: pharmacy (صيدلية), drug_store (مذخر), store (متجر).
     */
    private function normalizeAccountType(?string $value): ?string
    {
        $v = strtolower(trim((string) $value));

        $map = [
            "\u{0645}\u{0630}\u{062e}\u{0631}" => 'drug_store',
            "\u{0635}\u{064a}\u{062f}\u{0644}\u{064a}\u{0629}" => 'pharmacy',
            "\u{0645}\u{062a}\u{062c}\u{0631}" => 'store',
            'pharmacy' => 'pharmacy',
            'drug_store' => 'drug_store',
            'drugstore' => 'drug_store',
            'store' => 'store',
        ];

        if (isset($map[$v])) {
            return $map[$v];
        }
        if ($v === '') {
            return null;
        }
        return null;
    }

    /**
     * The customer's effective business/account type (source of truth).
     *
     * This is the persisted `account_type` when set. For legacy rows where it
     * was never backfilled, it falls back to the (normalised) role - only for
     * the three business roles. It NEVER infers from plan, subscription, route
     * or frontend state.
     */
    public function effectiveAccountType(): ?string
    {
        if ($this->account_type) {
            return $this->account_type;
        }
        return $this->normalizeAccountType($this->role);
    }

    /**
     * Arabic label for display purposes.
     */
    public function accountTypeLabel(): ?string
    {
        $labels = [
            'pharmacy' => 'صيدلية',
            'drug_store' => 'المذخر',
            'store' => 'متجر',
        ];
        return $labels[$this->effectiveAccountType()] ?? null;
    }

    private function normalizeRole(string $role): string
    {
        $role = trim(strtolower($role));

        // Normalize Arabic role names regardless of the source-file encoding.
        $arabicRoles = [
            "\u{0645}\u{062C}\u{0647}\u{0632}" => 'supplier',
            "\u{0627}\u{0644}\u{0645}\u{062C}\u{0647}\u{0632}" => 'supplier',
            "\u{0645}\u{0630}\u{062E}\u{0631}" => 'drug_store',
            "\u{0645}\u{062A}\u{062C}\u{0631}" => 'store',
            "\u{0643}\u{0627}\u{0634}\u{064A}\u{0631}" => 'cashier',
            "\u{0639}\u{0627}\u{0645}\u{0644}" => 'worker',
            "\u{0645}\u{0646}\u{062F}\u{0648}\u{0628}" => 'captain',
            "\u{0635}\u{064A}\u{062F}\u{0644}\u{064A}\u{0629}" => 'pharmacy',
            "\u{0645}\u{062F}\u{064A}\u{0631}" => 'admin',
        ];

        if (isset($arabicRoles[$role])) {
            return $arabicRoles[$role];
        }

        return match ($role) {
            'supplier', 'مجهز', 'المجهز' => 'supplier',
            'drug_store', 'drugstore', 'مذخر' => 'drug_store',
            'store', 'متجر' => 'store',
            'cashier', 'كاشير', 'كاشير مبيعات', 'sales_cashier' => 'cashier',
            'worker', 'عامل', 'employee' => 'worker',
            'captain', 'مندوب', 'driver', 'delivery' => 'captain',
            'pharmacy', 'صيدلية' => 'pharmacy',
            'admin', 'مدير' => 'admin',
            default => $role,
        };
    }
}
