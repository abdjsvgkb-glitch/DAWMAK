<?php

namespace Database\Seeders;

use App\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    /**
     * Seed the canonical subscription plans.
     *
     * Every plan carries a separate PHARMACY (صيدلية) and DRUG STORE (مذخر)
     * monthly/yearly price set. The Store (متجر) business type is FREE and has
     * no paid plan of its own; it subscribes to a Pharmacy plan (ترقية المتجر
     * إلى صيدلية) at pharmacy pricing.
     */
    public function run(): void
    {
        Plan::updateOrCreate(
            ['slug' => 'trial'],
            [
                'name' => 'تجربة مجانية',
                'description' => 'فترة تجريبية مجانية للمستخدمين الجدد',
                'price' => 0,
                'monthly_price' => 0,
                'yearly_price' => 0,
                'duration_days' => 30,
                'max_products' => 50,
                'features' => ['products' => true, 'reports' => false],
                'is_trial' => true,
                'is_active' => true,
            ]
        );

        Plan::updateOrCreate(
            ['slug' => 'basic'],
            [
                'name' => 'أساسية',
                'description' => 'باقة البداية للصيدليات والمذاخر',
                'price' => 5,
                'monthly_price' => 5,
                'yearly_price' => 48,
                'drug_store_monthly_price' => 6,
                'drug_store_yearly_price' => 58,
                'duration_days' => 30,
                'max_products' => 500,
                'features' => ['products' => true, 'reports' => true],
                'is_trial' => false,
                'is_active' => true,
            ]
        );

        Plan::updateOrCreate(
            ['slug' => 'smart'],
            [
                'name' => 'متقدمة',
                'description' => 'الباقة الأكثر شيوعاً بلا حدود للمتاجر الكبيرة',
                'price' => 15,
                'monthly_price' => 15,
                'yearly_price' => 144,
                'drug_store_monthly_price' => 18,
                'drug_store_yearly_price' => 173,
                'duration_days' => 30,
                'max_products' => null,
                'features' => ['products' => true, 'reports' => true],
                'is_trial' => false,
                'is_active' => true,
            ]
        );

        Plan::updateOrCreate(
            ['slug' => 'prime'],
            [
                'name' => 'ممتازة',
                'description' => 'باقة متكاملة بأعلى الحدود والمزايا المتقدمة',
                'price' => 25,
                'monthly_price' => 25,
                'yearly_price' => 240,
                'drug_store_monthly_price' => 30,
                'drug_store_yearly_price' => 288,
                'duration_days' => 30,
                'max_products' => null,
                'features' => ['products' => true, 'reports' => true],
                'is_trial' => false,
                'is_active' => true,
            ]
        );
    }
}
