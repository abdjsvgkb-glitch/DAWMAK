<?php

namespace Tests\Feature;

use App\Models\{Client, InventoryBatch, MarketplaceListing, Order, Product, User};
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MoneySecurityTest extends TestCase
{
    use RefreshDatabase;

    private function user(string $role): User
    {
        return User::create(['name' => $role, 'email' => uniqid() . '@t.test', 'password' => 'secret1234', 'role' => $role]);
    }

    private function product(User $seller): Product
    {
        $p = Product::create(['user_id' => $seller->id, 'name' => 'P', 'scientific_name' => 'P', 'price' => 10,
            'quantity' => 50, 'barcode' => uniqid(), 'expiry_date' => now()->addYear()->toDateString()]);
        InventoryBatch::create(['product_id' => $p->id, 'batch_number' => 'B', 'quantity' => 50,
            'expiry_date' => now()->addYear()->toDateString()]);

        return $p;
    }

    private function order(User $seller, Product $p, array $extra = [], array $item = [])
    {
        return $this->withoutMiddleware(\App\Http\Middleware\EnsureSubscriptionActive::class)
            ->postJson('/api/orders', array_merge(['supplier_id' => $seller->id,
                'items' => [array_merge(['product_id' => $p->id, 'quantity' => 2], $item)]], $extra));
    }

    public function test_buyer_cannot_set_price_discount_or_edit_it_later(): void
    {
        $seller = $this->user('drug_store');
        $p = $this->product($seller);
        Sanctum::actingAs($this->user('pharmacy'));

        $this->order($seller, $p, ['discount_percent' => 100])->assertForbidden();
        $this->order($seller, $p, [], ['price' => 0])->assertStatus(400);
        $listing = MarketplaceListing::create(['makhkhir_id' => $seller->id, 'product_id' => $p->id,
            'marketplace_price' => 10, 'quantity_for_sale' => 10]);
        $this->order($seller, $p, [], ['price' => 0, 'listing_id' => $listing->id])->assertSuccessful();
        $order = Order::firstOrFail();
        $this->assertEquals(20, $order->total_amount);
        $this->putJson("/api/orders/{$order->id}", ['discount_percent' => 100])->assertForbidden();
    }

    public function test_seller_can_still_override_price(): void
    {
        $seller = $this->user('drug_store');
        $p = $this->product($seller);
        Sanctum::actingAs($seller);

        $this->order($seller, $p, [], ['price' => 8])->assertSuccessful();
        $this->assertEquals(16, Order::firstOrFail()->total_amount);
    }

    public function test_foreign_client_debt_is_untouched(): void
    {
        $seller = $this->user('drug_store');
        $p = $this->product($seller);
        $client = Client::create(['user_id' => $this->user('drug_store')->id, 'name' => 'C', 'credit_limit' => 1000, 'current_debt' => 0]);
        Sanctum::actingAs($seller);

        $this->order($seller, $p, ['client_id' => $client->id, 'payment_method' => 'credit'])->assertForbidden();
        $this->assertEquals(0, $client->fresh()->current_debt);
    }

    public function test_discount_is_not_applied_twice(): void
    {
        $seller = $this->user('drug_store');
        $p = $this->product($seller);
        Sanctum::actingAs($seller);

        $this->order($seller, $p, ['discount_percent' => 10])->assertSuccessful();
        $order = Order::firstOrFail();
        foreach ([10, 10] as $d) {
            $this->putJson("/api/orders/{$order->id}", ['discount_percent' => $d])->assertOk();
        }
        $this->assertEquals(18, $order->fresh()->total_amount);
        $this->putJson("/api/orders/{$order->id}", ['payment_method' => 'cash', 'amount_paid' => 18])->assertOk();
        $this->assertEquals(18, $order->fresh()->total_amount);
    }

    public function test_activation_code_works_once(): void
    {
        $plan = \App\Models\Plan::create(['name' => 'T', 'slug' => 't-once', 'price' => 1, 'duration_days' => 30]);
        \App\Models\ActivationCode::create(['code' => 'ONCE-1', 'plan_id' => $plan->id, 'duration_days' => 30]);
        Sanctum::actingAs($this->user('pharmacy'));
        $this->postJson('/api/subscription/activate', ['code' => 'ONCE-1'])->assertCreated();
        $this->postJson('/api/subscription/activate', ['code' => 'ONCE-1'])->assertStatus(422);
    }

    public function test_resent_offline_sale_is_recorded_once(): void
    {
        $pharmacy = $this->user('pharmacy');
        $p = $this->product($pharmacy);
        $inv = \App\Models\PharmacyInventory::create(['pharmacy_id' => $pharmacy->id, 'product_id' => $p->id,
            'stock_quantity' => 10, 'retail_price' => 5, 'cost_price' => 3]);
        Sanctum::actingAs($pharmacy);
        $this->withoutMiddleware([\App\Http\Middleware\EnsureSubscriptionActive::class, \App\Http\Middleware\EnsureFeatureEnabled::class]);
        $sale = ['client_ref' => 'abc', 'items' => [['pharmacy_inventory_id' => $inv->id, 'quantity' => 2]],
            'payment_method' => 'cash', 'amount_paid' => 10];

        $this->postJson('/api/pharmacy/pos/checkout', $sale)->assertSuccessful();
        $this->getJson('/api/pharmacy/pos/search?q=P')->assertOk()->assertJsonStructure([['cost_price', 'retail_price', 'stock_quantity', 'product']]);
        $this->postJson('/api/pharmacy/pos/checkout', $sale)->assertOk();
        $this->assertSame(1, Order::count());
        $this->assertEquals(8, $inv->fresh()->stock_quantity);
        $this->getJson('/api/pharmacy/alerts')->assertOk()->assertJsonPath('low.0.quantity', 8);
    }

    public function test_admin_accounts_are_protected(): void
    {
        $this->withoutMiddleware([\App\Http\Middleware\EnsureSubscriptionActive::class, \App\Http\Middleware\EnsureFeatureEnabled::class]);
        $super = $this->user('super_admin');
        Sanctum::actingAs($this->user('admin'));
        $this->deleteJson("/api/admin/users/{$super->id}")->assertStatus(422);
        $this->postJson('/api/admin/users/upgrade-role', ['user_id' => $super->id, 'new_role' => 'cashier'])->assertForbidden();
        $this->assertSame('super_admin', $super->fresh()->role);
        Sanctum::actingAs($super);
        $this->postJson('/api/settings/usd-rate', ['rate' => 1500])->assertOk();
    }

    public function test_datamatrix_scan_and_expired_batch_block(): void
    {
        $pharmacy = $this->user('pharmacy');
        $p = $this->product($pharmacy);
        $p->update(['barcode' => '6291234567890']);
        $inv = \App\Models\PharmacyInventory::create(['pharmacy_id' => $pharmacy->id, 'product_id' => $p->id,
            'stock_quantity' => 5, 'retail_price' => 5, 'expiry_date' => now()->addYear()->toDateString()]);
        Sanctum::actingAs($pharmacy);
        $this->withoutMiddleware([\App\Http\Middleware\EnsureSubscriptionActive::class, \App\Http\Middleware\EnsureFeatureEnabled::class]);

        $this->getJson('/api/pharmacy/pos/barcode/010629123456789017271231')->assertOk()->assertJsonPath('id', $inv->id);

        $inv->update(['expiry_date' => now()->subDay()->toDateString()]);
        $this->getJson('/api/pharmacy/pos/barcode/6291234567890')->assertNotFound();
        $this->postJson('/api/pharmacy/pos/checkout', ['items' => [['pharmacy_inventory_id' => $inv->id, 'quantity' => 1]],
            'payment_method' => 'cash', 'amount_paid' => 5])->assertStatus(400);
        $this->assertEquals(5, $inv->fresh()->stock_quantity);
    }

    public function test_pharmacy_cashier_sells_but_cannot_see_cost_or_manage(): void
    {
        $pharmacy = $this->user('pharmacy');
        $p = $this->product($pharmacy);
        $inv = \App\Models\PharmacyInventory::create(['pharmacy_id' => $pharmacy->id, 'product_id' => $p->id,
            'stock_quantity' => 10, 'retail_price' => 5, 'cost_price' => 3]);
        $cashier = $this->user('cashier');
        $cashier->update(['parent_id' => $pharmacy->id]);
        $this->withoutMiddleware([\App\Http\Middleware\EnsureSubscriptionActive::class, \App\Http\Middleware\EnsureFeatureEnabled::class]);
        Sanctum::actingAs($cashier);

        $res = $this->getJson('/api/pharmacy/pos/search?q=P')->assertOk();
        $this->assertStringNotContainsString('cost_price', $res->getContent());
        $this->assertStringContainsString('retail_price', $res->getContent());
        $this->postJson('/api/pharmacy/pos/checkout', ['items' => [['pharmacy_inventory_id' => $inv->id, 'quantity' => 2]],
            'payment_method' => 'cash', 'amount_paid' => 10])->assertSuccessful();
        $this->assertEquals(8, $inv->fresh()->stock_quantity);

        Sanctum::actingAs($cashier);
        $this->putJson("/api/pharmacy/pos/price/{$inv->id}", ['price' => 1])->assertForbidden();
        Sanctum::actingAs($cashier);
        $this->getJson('/api/pharmacy/inventory/stats')->assertForbidden();
        Sanctum::actingAs($cashier);
        $this->postJson('/api/pharmacy/inventory/add', [])->assertForbidden();

        $stranger = $this->user('cashier');
        $stranger->update(['parent_id' => $this->user('pharmacy')->id]);
        Sanctum::actingAs($stranger);
        $this->postJson('/api/pharmacy/pos/checkout', ['items' => [['pharmacy_inventory_id' => $inv->id, 'quantity' => 1]],
            'payment_method' => 'cash', 'amount_paid' => 5])->assertStatus(400);
        $this->assertEquals(8, $inv->fresh()->stock_quantity);
    }

    public function test_staff_use_owner_subscription_and_owner_grants_permissions(): void
    {
        $owner = $this->user('drug_store');
        $cashier = $this->user('cashier');
        $cashier->update(['parent_id' => $owner->id]);
        $stranger = $this->user('drug_store');
        $this->withoutMiddleware(\App\Http\Middleware\EnsureSubscriptionActive::class);
        $this->withoutMiddleware(\App\Http\Middleware\EnsureFeatureEnabled::class);

        $this->assertTrue($cashier->subscriptionOwner()->is($owner));
        $this->assertTrue($owner->subscriptionOwner()->is($owner));

        Sanctum::actingAs($stranger);
        $this->putJson("/api/admin/users/{$cashier->id}/permissions", ['permissions' => ['add_stock']])->assertForbidden();
        Sanctum::actingAs($owner);
        $this->putJson("/api/admin/users/{$cashier->id}/permissions", ['permissions' => ['delete_all']])->assertStatus(422);
        $this->putJson("/api/admin/users/{$cashier->id}/permissions", ['permissions' => ['add_stock']])->assertOk();
        $this->assertSame(['add_stock'], $cashier->fresh()->permissions);
    }

    public function test_only_admin_changes_usd_rate(): void
    {
        $this->withoutMiddleware(\App\Http\Middleware\EnsureSubscriptionActive::class);
        Sanctum::actingAs($this->user('drug_store'));
        $this->postJson('/api/settings/usd-rate', ['rate' => 1000])->assertForbidden();
        Sanctum::actingAs($this->user('admin'));
        $this->postJson('/api/settings/usd-rate', ['rate' => 1500])->assertOk();
        $this->postJson('/api/settings/usd-rate', ['rate' => 0])->assertStatus(422);
    }
}
