<?php

namespace Tests\Feature;

use App\Http\Controllers\OrderController;
use App\Models\InventoryBatch;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

class OrderOwnershipTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $db = database_path('testing-owner-' . getmypid() . '.sqlite');
        if (File::exists($db)) {
            File::delete($db);
        }
        File::put($db, '');

        Config::set('database.default', 'sqlite');
        Config::set('database.connections.sqlite.database', $db);

        $this->artisan('migrate', ['--database' => 'sqlite', '--force' => true])->run();
    }

    public function test_store_rejects_order_for_product_owned_by_different_supplier(): void
    {
        $pharmacy = User::create([
            'name' => 'Pharmacy C',
            'email' => 'pharmacy-c-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'pharmacy',
        ]);

        $supplierA = User::create([
            'name' => 'Supplier A',
            'email' => 'supplier-a-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'supplier',
        ]);

        $supplierB = User::create([
            'name' => 'Supplier B',
            'email' => 'supplier-b-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'supplier',
        ]);

        // The product belongs to supplier A only.
        $product = Product::create([
            'user_id' => $supplierA->id,
            'name' => 'Owned Product',
            'scientific_name' => 'Owned',
            'price' => 10,
            'quantity' => 20,
            'barcode' => 'OWNED-' . uniqid(),
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        InventoryBatch::create([
            'product_id' => $product->id,
            'batch_number' => 'B-OWN',
            'barcode' => 'OWNED-BATCH',
            'quantity' => 10,
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        Auth::login($pharmacy);

        // Attacker tries to buy the product but points the order at supplier B.
        $request = Request::create('/orders', 'POST', [
            'supplier_id' => $supplierB->id,
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 1,
                'price' => 10,
            ]],
            'payment_method' => 'cash',
            'amount_paid' => 10,
            'delivery_method' => 'pickup',
        ]);

        $response = (new OrderController())->store($request);

        $this->assertSame(400, $response->getStatusCode());
        $data = json_decode($response->getContent(), true);
        $this->assertStringContainsString('لا يتبع المجهز', $data['message'] ?? '');

        // The supplier must not have been credited with this order.
        $this->assertSame(0, Order::where('supplier_id', $supplierB->id)->count());
    }
}