<?php

namespace Tests\Feature;

use App\Models\InventoryBatch;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class OrderSupplierAssignmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_order_can_be_created_using_drug_store_id_when_supplier_id_is_missing(): void
    {
        $pharmacy = User::create([
            'name' => 'Pharmacy Test',
            'email' => 'pharmacy-test@example.com',
            'password' => Hash::make('password'),
            'role' => 'pharmacy',
        ]);
        $supplier = User::create([
            'name' => 'Supplier Test',
            'email' => 'supplier-test@example.com',
            'password' => Hash::make('password'),
            'role' => 'drug_store',
        ]);
        $product = Product::create([
            'user_id' => $supplier->id,
            'name' => 'Test Product',
            'scientific_name' => 'Test Product',
            'price' => 10,
            'quantity' => 100,
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        InventoryBatch::create([
            'product_id' => $product->id,
            'batch_number' => 'B1',
            'barcode' => 'B1',
            'quantity' => 10,
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        $this->actingAs($pharmacy, 'sanctum');

        $response = $this->postJson('/api/orders', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2, 'price' => 10],
            ],
            'drug_store_id' => $supplier->id,
            'payment_method' => 'cash',
            'amount_paid' => 20,
        ]);

        $response->assertStatus(201);
        $this->assertDatabaseHas('orders', [
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $supplier->id,
            'supplier_id' => $supplier->id,
        ]);
    }
}
