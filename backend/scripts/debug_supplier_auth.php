<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

$user = App\Models\User::where('role', 'drug_store')->first();
if (!$user) {
    echo "No drug_store user found\n";
    exit(1);
}

$controller = new App\Http\Controllers\SupplierController();
$ref = new ReflectionClass($controller);
$method = $ref->getMethod('isSupplierActor');
$method->setAccessible(true);
var_dump($user->role);
var_dump($method->invoke($controller, $user));
