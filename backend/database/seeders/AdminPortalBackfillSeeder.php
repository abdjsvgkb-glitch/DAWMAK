<?php

namespace Database\Seeders;

use App\Models\Plan;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class AdminPortalBackfillSeeder extends Seeder
{
    public function run(): void
    {
        foreach (Plan::all() as $p) {
            $name = $p->name;
            $slug = $p->slug;
            if (!$slug) {
                if (str_contains($name, 'تجربة') || str_contains($name, 'trial')) $slug = 'trial';
                elseif (str_contains($name, 'أساس') || str_contains($name, 'basic')) $slug = 'basic';
                elseif (str_contains($name, 'متقد') || str_contains($name, 'smart') || str_contains($name, 'advanced')) $slug = 'smart';
                elseif (str_contains($name, 'بريميوم') || str_contains($name, 'premium') || str_contains($name, 'prime')) $slug = 'prime';
                else $slug = Str::slug($name);
            }
            $p->slug = $slug;
            if ($p->monthly_price === null) $p->monthly_price = (float) $p->price;
            if ($p->yearly_price === null) $p->yearly_price = round(((float) $p->price ?: 5) * 10, 2);
            if ($p->max_products === null) $p->max_products = $p->is_trial ? 500 : (str_contains($slug, 'basic') ? 1000 : 5000);
            if ($p->max_users === null) $p->max_users = 10;
            if ($p->max_branches === null) $p->max_branches = $p->is_trial ? 1 : 3;
            if ($p->max_warehouses === null) $p->max_warehouses = $p->is_trial ? 1 : 2;
            if ($p->limits === null) $p->limits = ['max_products' => $p->max_products, 'max_users' => $p->max_users, 'max_branches' => $p->max_branches, 'max_warehouses' => $p->max_warehouses];
            $p->save();
        }

        if (!Plan::where('slug', 'prime')->exists()) {
            Plan::create([
                'name' => 'بريميوم',
                'slug' => 'prime',
                'description' => 'باقة بريميوم لجميع الصلاحيات بلا حدود',
                'price' => 30, 'monthly_price' => 30, 'yearly_price' => 300, 'duration_days' => 30,
                'max_products' => null, 'max_users' => 50, 'max_branches' => 10, 'max_warehouses' => 5,
                'limits' => ['max_products' => -1, 'max_users' => 50, 'max_branches' => 10, 'max_warehouses' => 5],
                'is_trial' => false, 'is_active' => true,
            ]);
        }

        // Promote existing full admins to super_admin so full portal control is available.
        $admins = User::whereIn('role', ['admin', 'super_admin'])->get();
        foreach ($admins as $admin) {
            $admin->role = 'super_admin';
            $admin->save();
        }
    }
}
