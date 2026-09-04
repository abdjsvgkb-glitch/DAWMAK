<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Seeds ONLY the admin/super_admin/support_admin accounts.
 * Safe to run on an existing populated DB: uses updateOrCreate by email and
 * never touches business users.
 */
class AdminAccountsSeeder extends Seeder
{
    public function run(): void
    {
        $accounts = [
            ['email' => 'admin@example.com',       'name' => 'Admin',        'role' => 'admin'],
            ['email' => 'superadmin@example.com',  'name' => 'Super Admin',  'role' => 'super_admin'],
            ['email' => 'support@example.com',     'name' => 'Support Admin','role' => 'support_admin'],
        ];

        foreach ($accounts as $acct) {
            User::updateOrCreate(
                ['email' => $acct['email']],
                [
                    'name' => $acct['name'],
                    'password' => Hash::make('password'),
                    'role' => $acct['role'],
                    'parent_id' => null,
                ]
            );
        }
    }
}
