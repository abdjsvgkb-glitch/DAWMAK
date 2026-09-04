<?php
require __DIR__ . '/vendor/autoload.php';
$app = require_once __DIR__ . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\User;
use App\Models\Plan;
use Illuminate\Support\Facades\Hash;

$email = 'e2e_pharmacy@test.local';
$u = User::updateOrCreate(
    ['email' => $email],
    ['name' => 'E2E Pharmacy', 'password' => Hash::make('password'), 'role' => 'pharmacy']
);

$plan = Plan::where('is_active', true)->first() ?? Plan::first();
if (!$plan) {
    echo 'NO PLAN FOUND - cannot create subscription' . PHP_EOL;
    exit(1);
}

$active = $u->subscriptions()
    ->where('status', 'active')
    ->whereDate('ends_at', '>=', now()->toDateString())
    ->latest('id')
    ->first();

if (!$active) {
    $u->subscriptions()->create([
        'plan_id' => $plan->id,
        'activation_code_id' => null,
        'starts_at' => now()->toDateString(),
        'ends_at' => now()->addYear()->toDateString(),
        'status' => 'active',
    ]);
}

echo 'id=' . $u->id . ' email=' . $u->email . ' role=' . $u->role . ' sub=active' . PHP_EOL;