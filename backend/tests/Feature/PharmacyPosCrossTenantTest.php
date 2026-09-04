<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\Order;
use App\Models\PharmacyInventory;
use App\Models\Plan;
use App\Models\Product;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Security Fix #1 — Cross-tenant IDOR regression tests.
 *
 * Guards that PharmacyPosController::checkout only ever resolves a
 * client owned by the authenticated pharmacy (tenant isolation on
 * client_id), and that rejected cross-tenant attempts leave the other
 * tenant's data untouched.
 */
class PharmacyPosCrossTenantTest extends TestCase
{
    protected $pharmacyA;
    protected $pharmacyB;
    protected $clientA;
    protected $clientB;
    protected $product;
    protected $inventory;
    protected $plan;
    protected $orderIds = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->plan = Plan::create([
            'name' => 'Audit Plan',
            'price' => 0,
            'duration_days' => 30,
            'is_trial' => true,
            'is_active' => true,
        ]);

        $this->pharmacyA = $this->makePharmacy('posA');
        $this->pharmacyB = $this->makePharmacy('posB');

        $this->clientA = Client::create([
            'user_id' => $this->pharmacyA->id,
            'name' => 'Client Owned By A',
            'credit_limit' => 10000,
            'current_debt' => 0,
            'balance_due' => 0,
            'tier' => 'Normal',
        ]);

        $this->clientB = Client::create([
            'user_id' => $this->pharmacyB->id,
            'name' => 'Client Owned By B',
            'credit_limit' => 10000,
            'current_debt' => 0,
            'balance_due' => 0,
            'tier' => 'Normal',
        ]);

        $this->product = Product::create([
            'user_id' => $this->pharmacyA->id,
            'name' => 'POS Tenant Isolation Product',
            'scientific_name' => 'POS Tenant Isolation Product Scientific',
            'price' => 10,
            'quantity' => 100,
            'barcode' => 'POS-TI-' . uniqid(),
            'expiry_date' => now()->addYear()->toDateString(),
        ]);

        $this->inventory = PharmacyInventory::create([
            'pharmacy_id' => $this->pharmacyA->id,
            'product_id' => $this->product->id,
            'batch_number' => 'AUDIT-BATCH',
            'expiry_date' => now()->addYear()->toDateString(),
            'stock_quantity' => 100,
            'cost_price' => 5,
            'retail_price' => 20,
            'minimum_stock_threshold' => 0,
        ]);
    }

    protected function makePharmacy(string $slug): User
    {
        $user = User::create([
            'name' => 'Pharmacy ' . $slug,
            'email' => $slug . '-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => 'pharmacy',
        ]);

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $this->plan->id,
            'starts_at' => now()->subDay()->toDateString(),
            'ends_at' => now()->addMonth()->toDateString(),
            'status' => 'active',
        ]);

        return $user;
    }

    protected function checkoutPayload(array $overrides = []): array
    {
        return array_merge([
            'items' => [[
                'pharmacy_inventory_id' => $this->inventory->id,
                'quantity' => 2,
            ]],
            'payment_method' => 'credit',
            'amount_paid' => 0,
        ], $overrides);
    }

    public function test_pharmacy_a_can_checkout_with_its_own_client(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $response = $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'client_id' => $this->clientA->id,
        ]));

        $response->assertStatus(201);
        $response->assertJsonPath('order.client_id', $this->clientA->id);
        $response->assertJsonPath('order.payment_method', 'credit');

        $this->assertSame(1, (int) Order::where('id', $response->json('order.id'))->count());
        $this->assertSame(40.0, (float) Order::find($response->json('order.id'))->total_amount);
        $this->assertSame(40.0, (float) Order::find($response->json('order.id'))->due_amount);
        $this->assertSame(40.0, (float) $this->clientA->fresh()->current_debt);
        $this->assertSame(98, (int) $this->inventory->fresh()->stock_quantity);

        $this->orderIds[] = $response->json('order.id');
    }

    public function test_pharmacy_a_cannot_checkout_with_pharmacy_b_client(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'client_id' => $this->clientB->id,
        ]))->assertStatus(400);

        // Pharmacy B's debt is untouched.
        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
        $this->assertSame(0.0, (float) $this->clientB->fresh()->balance_due);

        // No order was attached to Pharmacy B's client.
        $this->assertSame(0, Order::where('client_id', $this->clientB->id)->count());
        $this->assertSame(0, Order::where('pharmacy_id', $this->pharmacyB->id)->count());

        // Transaction rolled back: Pharmacy A's stock is unchanged.
        $this->assertSame(100, (int) $this->inventory->fresh()->stock_quantity);
    }

    public function test_pharmacy_a_cannot_checkout_with_foreign_client_even_cash_paid_in_full(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'client_id' => $this->clientB->id,
            'payment_method' => 'cash',
            'amount_paid' => 40,
        ]))->assertStatus(400);

        $this->assertSame(0.0, (float) $this->clientB->fresh()->current_debt);
        $this->assertSame(0, Order::where('client_id', $this->clientB->id)->count());
        $this->assertSame(100, (int) $this->inventory->fresh()->stock_quantity);
    }

    public function test_normal_cash_checkout_without_client_still_works(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $response = $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'payment_method' => 'cash',
            'amount_paid' => 40,
        ]));

        $response->assertStatus(201);
        $response->assertJsonPath('order.client_id', null);
        $response->assertJsonPath('order.payment_method', 'cash');
        $this->assertSame(0.0, (float) $response->json('order.due_amount'));
        $this->assertSame(0.0, (float) $response->json('order.change_due'));

        $this->assertSame(98, (int) $this->inventory->fresh()->stock_quantity);
        $this->assertSame(0.0, (float) $this->clientA->fresh()->current_debt);

        $this->orderIds[] = $response->json('order.id');
    }

    public function test_partial_payment_with_own_client_still_works(): void
    {
        Sanctum::actingAs($this->pharmacyA);

        $response = $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'client_id' => $this->clientA->id,
            'payment_method' => 'partial',
            'amount_paid' => 10,
        ]));

        $response->assertStatus(201);
        $response->assertJsonPath('order.client_id', $this->clientA->id);
        $response->assertJsonPath('order.payment_method', 'partial');
        $this->assertSame(10.0, (float) $response->json('order.amount_paid'));
        $this->assertSame(30.0, (float) $response->json('order.due_amount'));
        $this->assertSame(0.0, (float) $response->json('order.change_due'));

        // Only the unpaid remainder is added to the client's debt.
        $this->assertSame(30.0, (float) $this->clientA->fresh()->current_debt);
        $this->assertSame(98, (int) $this->inventory->fresh()->stock_quantity);

        $this->orderIds[] = $response->json('order.id');
    }

    public function test_credit_checkout_still_enforces_credit_limit_for_owned_client(): void
    {
        $this->clientA->forceFill(['credit_limit' => 10])->save();

        Sanctum::actingAs($this->pharmacyA);

        $this->postJson('/api/pharmacy/pos/checkout', $this->checkoutPayload([
            'client_id' => $this->clientA->id,
        ]))->assertStatus(400);

        $this->assertSame(0.0, (float) $this->clientA->fresh()->current_debt);
        // Transaction rolled back: no order and stock intact.
        $this->assertSame(0, Order::where('client_id', $this->clientA->id)->count());
        $this->assertSame(100, (int) $this->inventory->fresh()->stock_quantity);
    }

    protected function tearDown(): void
    {
        if (!empty($this->orderIds)) {
            DB::table('order_items')->whereIn('order_id', $this->orderIds)->delete();
            DB::table('order_events')->whereIn('order_id', $this->orderIds)->delete();
            DB::table('bonus_redemptions')->whereIn('order_id', $this->orderIds)->delete();
            DB::table('orders')->whereIn('id', $this->orderIds)->delete();
        }

        $userIds = [];
        foreach (['pharmacyA', 'pharmacyB'] as $prop) {
            if (isset($this->{$prop})) {
                $userIds[] = $this->{$prop}->id;
            }
        }

        foreach (['clientA', 'clientB'] as $prop) {
            if (isset($this->{$prop})) {
                DB::table('clients')->where('id', $this->{$prop}->id)->delete();
            }
        }

        if (isset($this->inventory)) {
            DB::table('pharmacy_inventories')->where('id', $this->inventory->id)->delete();
        }

        if (isset($this->product)) {
            DB::table('products')->where('id', $this->product->id)->delete();
        }

        if (!empty($userIds)) {
            DB::table('notifications')->whereIn('notifiable_id', $userIds)->delete();
            DB::table('subscriptions')->whereIn('user_id', $userIds)->delete();
            DB::table('users')->whereIn('id', $userIds)->delete();
        }

        if (isset($this->plan)) {
            DB::table('plans')->where('id', $this->plan->id)->delete();
        }

        parent::tearDown();
    }
}