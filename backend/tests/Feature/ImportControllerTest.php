<?php

namespace Tests\Feature;

use App\Http\Controllers\ImportController;
use App\Models\Plan;
use App\Models\Product;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

class ImportControllerTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $db = database_path('testing-import-' . getmypid() . '.sqlite');
        if (File::exists($db)) {
            File::delete($db);
        }
        File::put($db, '');

        Config::set('database.default', 'sqlite');
        Config::set('database.connections.sqlite.database', $db);

        $this->artisan('migrate', ['--database' => 'sqlite', '--force' => true])->run();
    }
    private function userWithProductCap(int $cap): User
    {
        $user = User::create([
            'name' => 'Pharmacy Importer',
            'email' => 'importer-' . uniqid() . '@example.com',
            'password' => 'secret123',
            'role' => 'pharmacy',
        ]);

        $plan = Plan::create([
            'name' => 'Cap ' . $cap,
            'slug' => 'cap-' . $cap . '-' . uniqid(),
            'limits' => ['max_products' => $cap],
        ]);

        Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'starts_at' => now()->toDateString(),
            'ends_at' => now()->addDays(30)->toDateString(),
            'status' => 'active',
        ]);

        return $user;
    }

    private function executeImport(User $user, array $rows): array
    {
        Auth::login($user);

        $csv = implode("\n", array_map(fn ($r) => implode(',', $r), $rows));

        $file = UploadedFile::fake()->createWithContent('import.csv', $csv);

        $request = Request::create('/import/execute', 'POST');
        $request->request->set('mapping', json_encode([
            'name' => 'اسم المنتج',
            'price' => 'السعر',
            'quantity' => 'الكمية',
            'expiry_date' => 'تاريخ الانتهاء',
        ]));
        $request->files->set('file', $file);

        $response = (new ImportController())->execute($request);

        $data = json_decode($response->getContent(), true);

        return $data;
    }

    public function test_execute_respects_cumulative_product_limit(): void
    {
        $user = $this->userWithProductCap(2);

        // Existing product proves the ceiling check is cumulative
        // against products already in the catalogue.
        Product::create([
            'user_id' => $user->id,
            'name' => 'موجود مسبقا',
            'scientific_name' => 'Pre',
            'price' => 5,
            'quantity' => 1,
            'expiry_date' => now()->addYear()->toDateString(),
        ]);

        $data = $this->executeImport($user, [
            ['اسم المنتج', 'السعر', 'الكمية', 'تاريخ الانتهاء'],
            ['منتج واحد جديد', '10', '5', '2027-01-01'],
            ['منتج اثنان جديد', '20', '5', '2027-01-01'],
            ['منتج ثلاثة جديد', '30', '5', '2027-01-01'],
        ]);

        $this->assertSame(1, $data['success_count']);
        $this->assertSame(2, $data['failed_count']);
        $this->assertGreaterThan(0, count($data['errors']));

        $this->assertCount(
            2,
            Product::where('user_id', $user->id)->get(),
            'يجب بقاء العدد ضمن الحد التراكمي (موجود + واحد جديد).'
        );
    }

    public function test_duplicate_names_do_not_count_twice_against_the_limit(): void
    {
        $user = $this->userWithProductCap(2);

        $data = $this->executeImport($user, [
            ['اسم المنتج', 'السعر', 'الكمية', 'تاريخ الانتهاء'],
            ['نفس المنتج', '10', '5', '2027-01-01'],
            ['نفس المنتج', '20', '5', '2027-01-01'],
            ['منتج ثالث جديد', '30', '5', '2027-01-01'],
        ]);

        // The duplicated name maps to one product row: three CSV rows succeed,
        // but only two unique products are stored — well under the cap of two
        // because repeats never consume extra limit headroom.
        $this->assertSame(3, $data['success_count']);
        $this->assertSame(0, $data['failed_count']);
        $this->assertCount(2, Product::where('user_id', $user->id)->get());
    }
}