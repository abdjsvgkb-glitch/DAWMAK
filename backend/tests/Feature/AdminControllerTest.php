<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_get_suppliers_returns_accounts_stored_with_arabic_supplier_role(): void
    {
        $admin = User::create([
            'name' => 'Admin',
            'email' => 'admin-role-test@example.com',
            'password' => Hash::make('password123'),
            'role' => 'admin',
        ]);

        $supplier = User::create([
            'name' => 'مجهز عربي',
            'email' => 'supplier-role-test@example.com',
            'password' => Hash::make('password123'),
            'role' => 'مجهز',
        ]);

        $this->actingAs($admin);

        $response = $this->getJson('/api/suppliers');

        $response->assertOk();
        $response->assertJsonFragment([
            'id' => $supplier->id,
            'name' => 'مجهز عربي',
            'email' => 'supplier-role-test@example.com',
            'role' => 'supplier',
        ]);
    }
}
