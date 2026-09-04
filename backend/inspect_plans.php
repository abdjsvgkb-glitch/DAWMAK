<?php
require __DIR__ . '/vendor/autoload.php';
$app = require __DIR__ . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$plans = \App\Models\Plan::orderBy('id')->get(['id','name','slug','price','monthly_price','yearly_price','is_trial','is_active','features','limits']);
foreach ($plans as $p) {
    echo "[{$p->id}] name={$p->name} slug=" . var_export($p->slug, true) . " price={$p->price} trial=" . ($p->is_trial?'1':'0') . " active=" . ($p->is_active?'1':'0') . PHP_EOL;
    echo "   features=" . json_encode($p->features, JSON_UNESCAPED_UNICODE) . PHP_EOL;
    echo "   limits=" . json_encode($p->limits, JSON_UNESCAPED_UNICODE) . PHP_EOL;
    echo PHP_EOL;
}
