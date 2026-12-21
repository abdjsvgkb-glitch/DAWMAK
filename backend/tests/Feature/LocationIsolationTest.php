<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LocationIsolationTest extends TestCase
{
    use RefreshDatabase;

    protected function makePharmacy(string $slug, string $role = 'pharmacy'): User
    {
        $plan = Plan::first() ?? Plan::create([
            'name' => 'Test Plan',
            'price' => 0,
            'duration_days' => 30,
            'is_trial' => true,
            'is_active' => true,
        ]);

        $user = User::create([
            'name' => 'User ' . $slug,
            'email' => $slug . '-' . uniqid() . '@example.com',
            'password' => 'secret1234',
            'role' => $role,
        ]);

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'starts_at' => now()->subDay()->toDateString(),
            'ends_at' => now()->addMonth()->toDateString(),
            'status' => 'active',
        ]);

        return $user;
    }

    private function located(User $u): User
    {
        $u->update(['location_lat' => 33.3, 'location_lng' => 44.4, 'location_updated_at' => now()]);
        return $u;
    }

    public function test_user_only_sees_self_and_own_team_not_other_tenants(): void
    {
        $storeA = $this->located($this->makePharmacy('storeA', 'drug_store'));
        $storeB = $this->located($this->makePharmacy('storeB', 'drug_store'));
        $captainA = $this->makePharmacy('capA', 'captain');
        $captainA->update(['parent_id' => $storeA->id]);
        $this->located($captainA);

        Sanctum::actingAs($storeA);
        $ids = collect($this->getJson('/api/suppliers/locations')->assertOk()->json())->pluck('id')->all();

        $this->assertContains($storeA->id, $ids);
        $this->assertContains($captainA->id, $ids);
        $this->assertNotContains($storeB->id, $ids);
    }
}
