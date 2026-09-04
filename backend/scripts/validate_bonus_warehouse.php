<?php

// Standalone integration validation for Bonus + Warehouse flows.
// Boots the Laravel app against the configured SQLite DB using a throwaway role.

require __DIR__ . '/../vendor/autoload.php';

$app = require __DIR__ . '/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\User;
use App\Models\Product;
use App\Models\InventoryBatch;
use App\Models\Warehouse;
use App\Services\BonusService;
use App\Models\BonusOffer;
use App\Models\BonusRedemption;
use App\Http\Controllers\OrderController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

$fails = 0;
function check($cond, $label) {
    global $fails;
    if ($cond) { echo "  PASS: $label\n"; }
    else { echo "  FAIL: $label\n"; $fails++; }
}

try {
    // ---- Setup: a drug store, a pharmacy, a product with stock
    $run = uniqid();
    $store = User::create(['name' => "Store $run", 'email' => "store$run@ex.com", 'password' => 'x', 'role' => 'drug_store']);
    $pharmacy = User::create(['name' => "Pharm $run", 'email' => "ph$run@ex.com", 'password' => 'x', 'role' => 'pharmacy']);

    $product = Product::create([
        'user_id' => $store->id, 'name' => "TestMed $run", 'scientific_name' => "Tm $run",
        'price' => 10, 'quantity' => 30, 'bonus_threshold' => 10, 'bonus_quantity' => 2,
        'expiry_date' => now()->addYear()->toDateString(), 'barcode' => "BC-$run",
    ]);

    // Two FEFO batches: one expiring sooner.
    InventoryBatch::create(['product_id' => $product->id, 'batch_number' => 'NB', 'barcode' => 'n', 'quantity' => 15, 'expiry_date' => now()->addMonths(3)->toDateString()]);
    InventoryBatch::create(['product_id' => $product->id, 'batch_number' => 'OB', 'barcode' => 'o', 'quantity' => 15, 'expiry_date' => now()->addYear()->toDateString()]);
    $product->update(['quantity' => 30]);

    Auth::login($store);

    // ---- Bonus offer (dedicated) buy 10 get 3
    $offer = BonusOffer::create([
        'user_id' => $store->id, 'product_id' => $product->id, 'name' => 'Promo',
        'buy_quantity' => 10, 'get_quantity' => 3, 'is_active' => true,
    ]);

    // ---- Build an order via the real controller (quantity 10 => bonus 3)
    $ctrl = new OrderController();
    $req = Request::create('/orders', 'POST', [
        'items' => [['product_id' => $product->id, 'quantity' => 10, 'price' => 10]],
        'payment_method' => 'cash', 'amount_paid' => 100,
        'supplier_id' => $store->id, 'drug_store_id' => $store->id,
        'customer_name' => 'Cust', 'customer_phone' => '0123', 'delivery_method' => 'pickup',
    ]);
    $res = $ctrl->store($req);
    $body = json_decode($res->getContent(), true);

    check($res->getStatusCode() === 201, "Order created (HTTP {$res->getStatusCode()})");
    if ($res->getStatusCode() !== 201) { echo json_encode($body); }

    // Stock after order: 30 - 10 (purchased) - 3 (bonus) = 17
    $remaining = InventoryBatch::where('product_id', $product->id)->sum('quantity');
    check($remaining === 17, "Stock reserved correctly (expected 17, got $remaining)");
    $product->refresh();
    check((int)$product->quantity === 17, "Product quantity synced to 17 (got {$product->quantity})");

    // Bonus order item with is_bonus = true, price 0
    $order = \App\Models\Order::with('orderItems')->find($body['id']);
    $bonusItem = $order->orderItems->first(fn($i) => $i->is_bonus);
    check($bonusItem && $bonusItem->quantity === 3 && (float)$bonusItem->price === 0.0, "Bonus order item 3x@0 recorded");
    check($order->total_amount == 100, "Total excludes bonus (100, got {$order->total_amount})");

    // Redemption audit row
    $red = BonusRedemption::where('order_id', $order->id)->first();
    check($red && $red->status === 'reserved' && $red->bonus_quantity === 3, "Bonus redemption reserved (3)");
    check($red && $red->bonus_offer_id == $offer->id, "Redemption linked to offer");

    // ---- Return the order: stock restored, redemption released
    $ctrl->returnOrder(new Request(), $order->id);
    $restored = InventoryBatch::where('product_id', $product->id)->sum('quantity');
    check($restored === 30, "Return restored stock to 30 (got $restored)");
    $red->refresh();
    check($red->status === 'released', "Redemption released on return");
    $order->refresh();
    check($order->status === 'returned', "Order status returned");

    // ---- Warehouse receive + transfer
    $whA = Warehouse::create(['user_id' => $store->id, 'name' => "A $run", 'location' => 'L1']);
    $whB = Warehouse::create(['user_id' => $store->id, 'name' => "B $run", 'location' => 'L2']);

    $wc = new App\Http\Controllers\WarehouseStockController();
    $r1 = Request::create("/warehouse-stock/{$whA->id}/receive", 'POST', [
        'product_id' => $product->id, 'batch_number' => 'WB', 'quantity' => 50,
        'expiry_date' => now()->addYear()->toDateString(),
    ]);
    $rr1 = $wc->receive($r1, $whA->id);
    check($rr1->getStatusCode() === 201, "Warehouse receive OK");

    $t1 = Request::create('/warehouse-stock/transfer', 'POST', [
        'product_id' => $product->id, 'from_warehouse_id' => $whA->id, 'to_warehouse_id' => $whB->id, 'quantity' => 20,
    ]);
    $rt1 = $wc->transfer($t1);
    check($rt1->getStatusCode() === 200, "Warehouse transfer OK");
    $aQty = InventoryBatch::where('warehouse_id', $whA->id)->sum('quantity');
    $bQty = InventoryBatch::where('warehouse_id', $whB->id)->sum('quantity');
    check($aQty === 30 && $bQty === 20, "Transfer split correct (A=$aQty, B=$bQty)");
    $total = InventoryBatch::where('product_id', $product->id)->sum('quantity');
    check($total === 80, "No stock lost in transfer (total 80, got $total)");

    // ---- Negative-stock guard: try to transfer more than available
    $t2 = Request::create('/warehouse-stock/transfer', 'POST', [
        'product_id' => $product->id, 'from_warehouse_id' => $whA->id, 'to_warehouse_id' => $whB->id, 'quantity' => 9999,
    ]);
    $rt2 = $wc->transfer($t2);
    check($rt2->getStatusCode() !== 200, "Transfer guard rejects overdraw (HTTP {$rt2->getStatusCode()})");

    // ---- Bonus offer activation toggle & service resolution
    $bc = new App\Http\Controllers\BonusController(app(BonusService::class) ?? null);
    if (!$bc) { $bc = new \App\Http\Controllers\BonusController(); }
    $svc = new BonusService();
    // deactivate offer -> should fall back to product rule (buy 10 get 2)
    $offer->update(['is_active' => false]);
    $rule = $svc->resolveRule($product, $store->id);
    check($rule && $rule['source'] === 'product' && $rule['get'] === 2, "Falls back to product rule when offer inactive");

    // ---- Pharmacy POS bonus path end-to-end
    $pharmInv = \App\Models\PharmacyInventory::create([
        'pharmacy_id' => $pharmacy->id,
        'product_id' => $product->id,
        'batch_number' => 'PB', 'barcode' => "PB-$run",
        'stock_quantity' => 20, 'retail_price' => 15, 'cost_price' => 5, 'expiry_date' => now()->addYear()->toDateString(),
    ]);
    // The pharmacy configures its OWN retail bonus offer (buy 10 get 3) on the
    // product it retails; pharmacy POS resolves offers scoped to the pharmacy.
    BonusOffer::create([
        'user_id' => $pharmacy->id, 'product_id' => $product->id, 'name' => 'PharmPromo',
        'buy_quantity' => 10, 'get_quantity' => 3, 'is_active' => true,
    ]);
    Auth::login($pharmacy);
    $pos = new \App\Http\Controllers\PharmacyPosController();
    $pReq = Request::create('/pharmacy/pos/checkout', 'POST', [
        'items' => [['pharmacy_inventory_id' => $pharmInv->id, 'quantity' => 10]],
        'payment_method' => 'cash', 'amount_paid' => 150,
    ]);
    $pRes = $pos->checkout($pReq);
    $pBody = json_decode($pRes->getContent(), true);
    check($pRes->getStatusCode() === 201, "Pharmacy POS checkout OK (HTTP {$pRes->getStatusCode()})");
    if (isset($pBody['message'])) { echo "    msg: {$pBody['message']}\n"; }
    $pOrder = \App\Models\Order::find($pBody['order']['id'] ?? 0);
    $pBonusItem = $pOrder ? $pOrder->orderItems->first(fn($i) => $i->is_bonus) : null;
    check($pBonusItem && $pBonusItem->quantity === 3, "POS bonus item 3x@0 (is_bonus)");
    $posRed = BonusRedemption::where('order_id', ($pBody['order']['id'] ?? null))->where('source', 'pharmacy_pos')->first();
    check($posRed && $posRed->status === 'reserved', "POS bonus redemption recorded");
    $pharmInv->refresh();
    check((int)$pharmInv->stock_quantity === 7, "POS stock deducted (20-10-3=7, got {$pharmInv->stock_quantity})");

    // ---- POS inventory endpoint now exposes bonus info for the UI
    $invRes = $pos->getInventory();
    $invBody = json_decode($invRes->getContent(), true);
    $withBonus = collect($invBody)->first(fn($g) => ($g['product_id'] ?? null) == $product->id);
    check(is_array($withBonus) && isset($withBonus['bonus']) && ($withBonus['bonus']['buy'] ?? 0) == 10, "POS inventory exposes bonus rule (buy=10)");

    echo "\n==== RESULT: " . ($fails === 0 ? 'ALL PASSED' : "$fails FAILURES") . " ====\n";
} catch (\Throwable $e) {
    echo "EXCEPTION: " . $e->getMessage() . "\n" . $e->getFile() . ":" . $e->getLine() . "\n";
    echo $e->getTraceAsString();
    echo "\n==== RESULT: " . ($fails === 0 ? 'ERROR RUN' : "$fails FAILURES") . " ====\n";
    exit(1);
}

exit($fails === 0 ? 0 : 1);
