<?php
require __DIR__ . '/vendor/autoload.php';
$app = require_once __DIR__ . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\Order;
use App\Models\Delivery;
use App\Models\User;

echo "== DELIVERY index() simulation per role ==\n";
foreach (User::orderBy('id')->get(['id', 'name', 'email', 'role', 'parent_id']) as $u) {
    $query = Delivery::with(['order', 'driver']);
    switch ($u->role) {
        case 'admin': break;
        case 'drug_store':
            $query->whereHas('order', fn ($q) => $q->where('drug_store_id', $u->id));
            break;
        case 'pharmacy':
            $query->whereHas('order', fn ($q) => $q->where('pharmacy_id', $u->id));
            break;
        case 'cashier':
            $query->whereHas('order', function ($q) use ($u) {
                $q->where('cashier_id', $u->id);
                if ($u->parent_id) $q->orWhere('drug_store_id', $u->parent_id);
            });
            break;
        case 'supplier':
            $query->whereHas('order', fn ($q) => $q->where('supplier_id', $u->id));
            break;
        case 'captain':
            $query->where('driver_id', $u->id);
            break;
        default:
            $query->where('driver_id', $u->id);
    }
    $ids = $query->pluck('id')->all();
    echo str_pad("{$u->id}", 4) . str_pad($u->role, 10) . str_pad($u->name, 20) . ' deliveries: ' . implode(',', $ids) . "\n";
}

echo "\n== Orders ownership columns ==\n";
foreach (Order::orderByDesc('id')->limit(15)->get() as $o) {
    echo "#{$o->id}\tpharmacy={$o->pharmacy_id}\tdrug_store={$o->drug_store_id}\tcashier={$o->cashier_id}\tsupplier={$o->supplier_id}\tclient_id={$o->client_id}\n";
}