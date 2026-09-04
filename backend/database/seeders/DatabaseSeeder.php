<?php

namespace Database\Seeders;

use App\Models\User;
use App\Models\Product;
use App\Models\InventoryBatch;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        User::updateOrCreate(
            ['email' => 'admin@example.com'],
            [
                'name' => 'Admin',
                'password' => Hash::make('password'),
                'role' => 'admin',
            ]
        );

        User::updateOrCreate(
            ['email' => 'superadmin@example.com'],
            [
                'name' => 'Super Admin',
                'password' => Hash::make('password'),
                'role' => 'super_admin',
            ]
        );

        User::updateOrCreate(
            ['email' => 'support@example.com'],
            [
                'name' => 'Support Admin',
                'password' => Hash::make('password'),
                'role' => 'support_admin',
            ]
        );

        $supplier = User::updateOrCreate(
            ['email' => 'supplier@example.com'],
            [
                'name' => 'مجهز رئيسي',
                'password' => Hash::make('password'),
                'role' => 'supplier',
            ]
        );

        User::updateOrCreate(
            ['email' => 'cashier@example.com'],
            [
                'name' => 'كاشير المبيعات',
                'password' => Hash::make('password'),
                'role' => 'cashier',
            ]
        );

        User::updateOrCreate(
            ['email' => 'worker@example.com'],
            [
                'name' => 'عامل المخزن',
                'password' => Hash::make('password'),
                'role' => 'worker',
            ]
        );

        $samples = [
            ['name' => 'Paracetamol 500mg', 'scientific_name' => 'Paracetamol', 'price' => 2.5, 'quantity' => 120, 'barcode' => '123456789001'],
            ['name' => 'Amoxicillin 500mg', 'scientific_name' => 'Amoxicillin', 'price' => 6.75, 'quantity' => 80, 'barcode' => '123456789002'],
            ['name' => 'Vitamin C 1000mg', 'scientific_name' => 'Ascorbic Acid', 'price' => 4.0, 'quantity' => 100, 'barcode' => '123456789003'],
        ];

        foreach ($samples as $sample) {
            $product = Product::updateOrCreate(
                ['user_id' => $supplier->id, 'name' => $sample['name']],
                [
                    'scientific_name' => $sample['scientific_name'],
                    'price' => $sample['price'],
                    'quantity' => $sample['quantity'],
                    'expiry_date' => now()->addYear()->toDateString(),
                    'bonus_quantity' => 0,
                    'bonus_threshold' => 0,
                    'barcode' => $sample['barcode'],
                ]
            );

            InventoryBatch::updateOrCreate(
                ['product_id' => $product->id, 'batch_number' => 'SEED-' . $product->id],
                [
                    'barcode' => $sample['barcode'],
                    'quantity' => $sample['quantity'],
                    'expiry_date' => now()->addYear()->toDateString(),
                ]
            );
        }

        $this->call(SettingsSeeder::class);
        $this->call(PlanSeeder::class);
        $this->call(DrugMasterSeeder::class);

        foreach (Product::whereNull('master_product_id')->get() as $product) {
            $master = \App\Models\DrugMasterProduct::where('name', $product->name)->first()
                ?? \App\Models\DrugMasterProduct::where('barcode', $product->barcode)->first();

            if ($master) {
                $product->update(['master_product_id' => $master->id]);
            }
        }
    }
}
