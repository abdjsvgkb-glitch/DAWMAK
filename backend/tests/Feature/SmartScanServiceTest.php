<?php

namespace Tests\Feature;

use App\Exceptions\SmartScanException;
use App\Models\InventoryBatch;
use App\Models\DrugMasterProduct;
use App\Models\Product;
use App\Models\SmartScan;
use App\Models\SmartScanItem;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\SmartScanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SmartScanServiceTest extends TestCase
{
    use RefreshDatabase;

    public function test_invoice_quantities_and_prices_keep_arabic_digits_and_missing_quantity_unset(): void
    {
        $items = app(SmartScanService::class)->normalizeItems([
            'items' => [
                ['name' => 'دواء أ', 'quantity' => '٣', 'price' => '١٬٢٥٠٫٥٠'],
                ['name' => 'دواء ب', 'quantity' => null, 'price' => '٢٥٠'],
            ],
        ], SmartScan::TYPE_INVOICE);

        $this->assertSame(3, $items[0]['quantity']);
        $this->assertSame(1250.5, $items[0]['price']);
        $this->assertSame(0, $items[1]['quantity']);
    }

    public function test_drugstore_invoice_adds_costed_batch_and_idempotently_updates_stock(): void
    {
        $user = User::create([
            'name' => 'Drugstore QA',
            'email' => uniqid('drugstore-') . '@example.test',
            'password' => bcrypt('password123'),
            'role' => 'drug_store',
        ]);
        $scan = SmartScan::create([
            'user_id' => $user->id,
            'scan_type' => SmartScan::TYPE_INVOICE,
            'status' => SmartScan::STATUS_PROCESSED,
            'confidence' => 90,
        ]);
        $item = SmartScanItem::create([
            'smart_scan_id' => $scan->id,
            'name' => 'Medicine QA',
            'scientific_name' => 'Medicine QA',
            'quantity' => 0,
            'price' => 3.25,
            'retail_price' => 8.5,
            'batch_number' => 'BATCH-QA',
            'expiry_date' => now()->addYear()->toDateString(),
        ]);
        $line = [
            'id' => $item->id,
            'name' => 'Medicine QA',
            'quantity' => 12,
            'price' => 3.25,
            'retail_price' => 8.5,
            'batch_number' => 'BATCH-QA',
            'expiry_date' => now()->addYear()->toDateString(),
        ];

        $service = app(SmartScanService::class);
        $first = $service->confirmScan($scan->id, [$line], $user);
        $second = $service->confirmScan($scan->id, [$line], $user);

        $this->assertSame('confirmed', $first['status']);
        $this->assertSame('already_confirmed', $second['status']);
        $this->assertSame(1, $first['created_products']);
        $this->assertDatabaseHas('products', [
            'user_id' => $user->id,
            'name' => 'Medicine QA',
            'price' => 8.5,
            'quantity' => 12,
        ]);
        $this->assertDatabaseHas('inventory_batches', [
            'batch_number' => 'BATCH-QA',
            'quantity' => 12,
            'cost_price' => 3.25,
        ]);
        $this->assertSame(1, InventoryBatch::count());
        $this->assertSame(1, StockMovement::count());
    }

    public function test_drugstore_confirm_rejects_unreadable_quantity_without_writing_stock(): void
    {
        $user = User::create([
            'name' => 'Drugstore QA',
            'email' => uniqid('drugstore-') . '@example.test',
            'password' => bcrypt('password123'),
            'role' => 'drug_store',
        ]);
        $scan = SmartScan::create([
            'user_id' => $user->id,
            'scan_type' => SmartScan::TYPE_INVOICE,
            'status' => SmartScan::STATUS_PROCESSED,
            'confidence' => 50,
        ]);
        $item = SmartScanItem::create([
            'smart_scan_id' => $scan->id,
            'name' => 'Unknown Quantity Medicine',
            'quantity' => 0,
            'price' => 3,
            'expiry_date' => now()->addYear()->toDateString(),
        ]);

        try {
            app(SmartScanService::class)->confirmScan($scan->id, [[
                'id' => $item->id,
                'name' => $item->name,
                'quantity' => 0,
                'price' => 3,
                'retail_price' => 5,
                'expiry_date' => now()->addYear()->toDateString(),
            ]], $user);
            $this->fail('Expected unreadable quantity to be rejected.');
        } catch (SmartScanException $e) {
            $this->assertSame('quantity_required', $e->reason());
        }

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('inventory_batches', 0);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_barcode_identification_prefers_the_tenant_catalog_and_returns_reference_name(): void
    {
        $user = User::create([
            'name' => 'Pharmacy QA',
            'email' => uniqid('pharmacy-') . '@example.test',
            'password' => bcrypt('password123'),
            'role' => 'pharmacy',
        ]);
        $product = Product::create([
            'user_id' => $user->id,
            'name' => 'My Catalog Name',
            'scientific_name' => 'Reference Generic',
            'price' => 7000,
            'quantity' => 0,
            'expiry_date' => now()->addYear()->toDateString(),
            'barcode' => '0123456789012',
        ]);
        DrugMasterProduct::create([
            'name' => 'Reference Medicine',
            'scientific_name' => 'Reference Generic',
            'barcode' => '0123456789012',
            'is_active' => true,
        ]);

        $result = app(SmartScanService::class)->identifyBarcode((int) $user->id, '0123456789012');

        $this->assertSame('0123456789012', $result['barcode']);
        $this->assertSame($product->id, $result['product']['id']);
        $this->assertSame('My Catalog Name', $result['product']['name']);
        $this->assertSame('Reference Medicine', $result['reference']['name']);

        $gtin14 = app(SmartScanService::class)->identifyBarcode((int) $user->id, '00123456789012');
        $this->assertSame($product->id, $gtin14['product']['id']);

        $otherTenant = User::create([
            'name' => 'Other Store',
            'email' => uniqid('store-') . '@example.test',
            'password' => bcrypt('password123'),
            'role' => 'drug_store',
        ]);
        $isolated = app(SmartScanService::class)->identifyBarcode((int) $otherTenant->id, '0123456789012');
        $this->assertNull($isolated['product']);
        $this->assertSame('Reference Medicine', $isolated['reference']['name']);
    }
}
