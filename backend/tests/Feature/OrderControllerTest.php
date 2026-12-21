<?php

namespace Tests\Feature;

use App\Http\Controllers\OrderController;
use App\Models\InventoryBatch;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class OrderControllerTest extends TestCase
{
    public function test_orders_payment_columns_are_present(): void
    {
        foreach (['payment_method', 'amount_paid', 'due_amount', 'change_due'] as $column) {
            $this->assertTrue(Schema::hasColumn('orders', $column), "orders.{$column} is missing");
        }
    }

    public function test_orders_can_store_selected_supplier_and_delivery_method(): void
    {
        $pharmacy = User::create(['name' => 'Pharmacy A', 'email' => 'pa-' . uniqid() . '@example.com', 'password' => 'secret1234', 'role' => 'pharmacy']);
        $supplier = User::create(['name' => 'Supplier A', 'email' => 'sa-' . uniqid() . '@example.com', 'password' => 'secret1234', 'role' => 'supplier']);

        DB::table('orders')->insert([
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $pharmacy->id,
            'supplier_id' => $supplier->id,
            'total_amount' => 50,
            'status' => 'pending',
            'delivery_method' => 'pickup',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $order = DB::table('orders')->latest('id')->first();

        $this->assertNotNull($order);
        $this->assertSame($supplier->id, (int) $order->supplier_id);
        $this->assertSame('pickup', $order->delivery_method);
    }

    public function test_store_accepts_supplier_accounts_with_arabic_role_name(): void
    {
        $pharmacy = User::create([
            'name' => 'Pharmacy User',
            'email' => 'pharmacy-user-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'pharmacy',
        ]);

        $supplier = User::create([
            'name' => 'Supplier User',
            'email' => 'supplier-user-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'مجهز',
        ]);

        $product = Product::create([
            'user_id' => $supplier->id,
            'name' => 'Test Product',
            'scientific_name' => 'Test Product Scientific',
            'price' => 10,
            'quantity' => 20,
            'barcode' => 'TEST-001',
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        InventoryBatch::create([
            'product_id' => $product->id,
            'batch_number' => 'B1',
            'barcode' => 'B1',
            'quantity' => 10,
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);
        $listing = \App\Models\MarketplaceListing::create(['makhkhir_id' => $product->user_id, 'product_id' => $product->id,
            'marketplace_price' => 10, 'quantity_for_sale' => 10]);


        Auth::login($pharmacy);

        $request = Request::create('/orders', 'POST', [
            'supplier_id' => $supplier->id,
            'items' => [[
                'product_id' => $product->id,
                'listing_id' => $listing->id,
                'quantity' => 1,
                'price' => 10,
            ]],
            'payment_method' => 'cash',
            'amount_paid' => 10,
            'delivery_method' => 'pickup',
            'customer_phone' => '123456789',
            'customer_location' => 'Test Location',
        ]);

        $controller = new OrderController();
        $response = $controller->store($request);

        $this->assertSame(201, $response->getStatusCode());
        $data = json_decode($response->getContent(), true);
        $this->assertSame($supplier->id, $data['supplier_id']);
        $this->assertSame('pending', $data['status']);
    }
}
