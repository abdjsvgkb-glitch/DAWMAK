<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

$user = App\Models\User::query()->select('id','name','email','role')->orderByDesc('id')->limit(10)->get();
foreach ($user as $u) {
    echo $u->id . '|' . $u->name . '|' . $u->email . '|' . $u->role . PHP_EOL;
}
