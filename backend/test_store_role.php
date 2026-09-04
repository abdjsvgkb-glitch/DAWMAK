<?php
require __DIR__.'/vendor/autoload.php';
$app = require_once __DIR__.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

// Test 1: Register as store
$email = 'manual_test_'.time().'@test.com';
$client = new \GuzzleHttp\Client(['base_uri' => 'http://127.0.0.1:8000']);

echo "=== TEST 1: Register as 'store' ===\n";
$res = $client->post('/api/register', [
    'json' => ['name' => 'Test Store', 'email' => $email, 'password' => 'password123', 'password_confirmation' => 'password123', 'role' => 'store'],
    'headers' => ['Accept' => 'application/json']
]);
$data = json_decode($res->getBody(), true);
echo "Register role: " . $data['user']['role'] . "\n";
$token = $data['token'];

echo "\n=== TEST 2: Login ===\n";
$res2 = $client->post('/api/login', [
    'json' => ['email' => $email, 'password' => 'password123'],
    'headers' => ['Accept' => 'application/json']
]);
$data2 = json_decode($res2->getBody(), true);
echo "Login role: " . $data2['user']['role'] . "\n";

echo "\n=== TEST 3: Check DB directly ===\n";
$user = \App\Models\User::where('email', $email)->first();
echo "DB role: " . $user->role . "\n";

echo "\n=== TEST 4: JSON serialize ===\n";
$json = $user->toArray();
echo "toArray role: " . $json['role'] . "\n";

echo "\n=== TEST 5: Response JSON ===\n";
$response = response()->json(['user' => $user]);
$jsonBody = json_decode($response->getContent(), true);
echo "response()->json role: " . $jsonBody['user']['role'] . "\n";

echo "\n=== RESULT ===\n";
if ($data['user']['role'] === 'store' && $data2['user']['role'] === 'store' && $user->role === 'store') {
    echo "ALL PASS - role is 'store' everywhere\n";
} else {
    echo "FAIL - check above output\n";
}
