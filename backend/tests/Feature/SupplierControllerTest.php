<?php

namespace Tests\Feature;

use App\Http\Controllers\SupplierController;
use App\Models\Order;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Tests\TestCase;

class SupplierControllerTest extends TestCase
{
    public function test_drug_store_can_view_orders_for_its_store(): void
    {
        $drugStore = User::create([
            'name' => 'Drug Store',
            'email' => 'drugstore-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'drug_store',
        ]);

        $supplier = User::create([
            'name' => 'Supplier',
            'email' => 'supplier-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'supplier',
        ]);

        $pharmacy = User::create([
            'name' => 'Pharmacy',
            'email' => 'pharmacy-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'pharmacy',
        ]);

        $order = Order::create([
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $drugStore->id,
            'supplier_id' => $supplier->id,
            'total_amount' => 100,
            'status' => 'pending',
        ]);

        Auth::login($drugStore);

        $controller = new SupplierController();
        $response = $controller->getOrders();

        $this->assertSame(200, $response->getStatusCode());
        $data = json_decode($response->getContent(), true);
        $this->assertCount(1, $data);
        $this->assertSame($order->id, $data[0]['id']);
    }

    public function test_supplier_cannot_view_orders_before_manager_approval(): void
    {
        $drugStore = User::create([
            'name' => 'Drug Store',
            'email' => 'drugstore2-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'drug_store',
        ]);

        $supplier = User::create([
            'name' => 'Supplier',
            'email' => 'supplier2-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'supplier',
        ]);

        $pharmacy = User::create([
            'name' => 'Pharmacy',
            'email' => 'pharmacy2-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'pharmacy',
        ]);

        $pendingOrder = Order::create([
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $drugStore->id,
            'supplier_id' => $supplier->id,
            'total_amount' => 100,
            'status' => 'pending',
        ]);

        Auth::login($supplier);

        $controller = new SupplierController();
        $response = $controller->getOrders();

        $this->assertSame(200, $response->getStatusCode());
        $data = json_decode($response->getContent(), true);
        $visibleIds = array_map(static fn ($item) => $item['id'], $data);
        $this->assertNotContains($pendingOrder->id, $visibleIds);
    }

    public function test_manager_must_select_supplier_before_approving_order(): void
    {
        $drugStore = User::create([
            'name' => 'Drug Store',
            'email' => 'drugstore3-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'drug_store',
        ]);

        $supplier = User::create([
            'name' => 'Supplier',
            'email' => 'supplier3-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'supplier',
        ]);

        $pharmacy = User::create([
            'name' => 'Pharmacy',
            'email' => 'pharmacy3-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'pharmacy',
        ]);

        $order = Order::create([
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $drugStore->id,
            'total_amount' => 100,
            'status' => 'pending',
        ]);

        Auth::login($drugStore);

        $controller = new SupplierController();
        $response = $controller->acceptOrder(new Request(), $order->id);

        $this->assertSame(422, $response->getStatusCode());
        $order->refresh();
        $this->assertSame('pending', $order->status);
        $this->assertNull($order->supplier_id);
    }

    public function test_only_the_assigned_supplier_can_view_the_order(): void
    {
        $drugStore = User::create([
            'name' => 'Drug Store',
            'email' => 'drugstore4-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'drug_store',
        ]);

        $supplierOne = User::create([
            'name' => 'Supplier One',
            'email' => 'supplier4-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'supplier',
        ]);

        $supplierTwo = User::create([
            'name' => 'Supplier Two',
            'email' => 'supplier5-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'supplier',
        ]);

        $pharmacy = User::create([
            'name' => 'Pharmacy',
            'email' => 'pharmacy4-' . Str::random(6) . '@example.com',
            'password' => 'secret123',
            'role' => 'pharmacy',
        ]);

        $order = Order::create([
            'pharmacy_id' => $pharmacy->id,
            'drug_store_id' => $drugStore->id,
            'supplier_id' => $supplierOne->id,
            'total_amount' => 100,
            'status' => 'accepted',
        ]);

        Auth::login($supplierTwo);

        $controller = new SupplierController();
        $response = $controller->getOrders();

        $this->assertSame(200, $response->getStatusCode());
        $data = json_decode($response->getContent(), true);
        $visibleIds = array_map(static fn ($item) => $item['id'], $data);
        $this->assertNotContains($order->id, $visibleIds);
    }
}
