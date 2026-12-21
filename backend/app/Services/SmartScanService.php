<?php

namespace App\Services;

use App\Exceptions\SmartScanException;
use App\Models\DrugMasterProduct;
use App\Models\InventoryBatch;
use App\Models\PharmacyInventory;
use App\Models\Product;
use App\Models\SmartScan;
use App\Models\SmartScanItem;
use App\Models\StockMovement;
use App\Models\User;
use App\Notifications\AppNotification;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * DAWMAK SMART SCAN — AI document extraction + Drug Master matching.
 *
 * Drives Google Gemini (Vision) strictly server-side, reusing the same
 * config/services.gemini credentials and the same endpoint style as the
 * existing OcrExtractionService.
 *
 * Write guarantees:
 *  - Extraction & candidate persistence are read-only; the ONLY write path
 *    is confirmScan(), called after the tenant confirms the review table.
 *  - confirmScan() is atomic: plan-cap validation happens BEFORE any write;
 *    products/inventory/scan-state transition live in ONE DB transaction;
 *    any exception rolls the whole thing back (zero partial writes).
 *  - Idempotent under retries & concurrency: the scan row is locked
 *    (lockForUpdate) and a conditional status transition (processed|draft →
 *    confirmed) is the commit point, so two concurrent requests can never
 *    both add inventory.
 *  - Money follows the existing inventory semantics: decimal columns, retail
 *    default = cost * 1.2 (same as PharmacyInventoryController::addToInventory).
 */
class SmartScanService
{
    private const MIN_MATCH_SCORE = 0.6;

    private const MAX_RETRIES = 1;

    public function __construct(
        protected SmartScanImageProcessor $imageProcessor,
        protected BonusService $bonusService,
    ) {}

    /**
     * Extract structured data from an already-stored image.
     *
     * @return array{parsed: array, confidence: float, raw_text: string}
     */
    public function analyze(string $imagePath, string $scanType): array
    {
        $absolutePath = storage_path('app/public/' . $imagePath);
        if (!is_file($absolutePath)) {
            throw new \RuntimeException('الصورة المرفوعة غير متوفرة على الخادم.');
        }

        $raw = $this->geminiStructured($absolutePath, $scanType);
        $parsed = ($raw['json'] ?? false) ?: [];
        $confidence = (float) ($raw['confidence'] ?? 0);

        return [
            'parsed' => $parsed,
            'confidence' => $confidence,
            'raw_text' => (string) ($raw['text'] ?? ''),
            'error' => $raw['error'] ?? null,
        ];
    }

    /**
     * Normalize a Gemini JSON result into a uniform item contract and
     * compute per-item confidence + uncertainty.
     */
    public function normalizeItems(array $parsed, string $scanType): array
    {
        $items = $parsed['items'] ?? [];
        if (!is_array($items)) {
            $items = [];
        }

        $normalized = [];
        foreach ($items as $rawItem) {
            if (!is_array($rawItem)) {
                continue;
            }

            $name = $this->clean((string) ($rawItem['name'] ?? ''));
            if ($name === '' && $scanType !== SmartScan::TYPE_PRESCRIPTION) {
                continue;
            }

            $confidence = $this->toConfidence($rawItem['confidence'] ?? null);
            $source = $this->normalizeSource($rawItem['source'] ?? 'printed');
            $possible = $rawItem['possible_values'] ?? null;
            $possible = is_array($possible) ? array_values(array_filter(array_map('strval', $possible))) : null;

            if ($scanType === SmartScan::TYPE_PRESCRIPTION && $name === '') {
                $name = 'عنصر غير مقروء (وصفة طبية)';
            }

            $normalized[] = [
                'name'             => $name,
                'scientific_name'  => $this->clean((string) ($rawItem['scientific_name'] ?? $rawItem['generic_name'] ?? '')),
                'strength'         => $this->clean((string) ($rawItem['strength'] ?? '')),
                'dosage_form'      => $this->clean((string) ($rawItem['dosage_form'] ?? $rawItem['form'] ?? '')),
                'manufacturer'     => $this->clean((string) ($rawItem['manufacturer'] ?? '')),
                'category'         => $this->clean((string) ($rawItem['category'] ?? '')),
                'barcode'          => $this->normalizeBarcode((string) ($rawItem['barcode'] ?? '')),
                'batch_number'     => $this->clean((string) ($rawItem['batch_number'] ?? $rawItem['batch'] ?? '')),
                'expiry_date'      => $this->cleanDate($rawItem['expiry_date'] ?? $rawItem['expiry'] ?? null),
                // Zero means the quantity could not be read. The review UI and
                // confirm endpoint require a real quantity instead of silently
                // inventing one box.
                'quantity'         => $this->toQuantity($rawItem['quantity'] ?? null),
                'price'            => max($this->toNumber($rawItem['price'] ?? $rawItem['unit_price'] ?? null), 0),
                'confidence'       => $confidence,
                'source'           => $source,
                'is_uncertain'     => $this->isUncertain($confidence, $source),
                'possible_values'  => $possible ?: null,
            ];
        }

        return $normalized;
    }

    /**
     * Atomically persist a scan + its candidate items. Extraction is the
     * only mutation here; a failure rolls back both the scan and its items.
     */
    public function createScan(int $userId, string $scanType, string $imagePath, array $payload, array $normalizedItems = []): SmartScan
    {
        return DB::transaction(function () use ($userId, $scanType, $imagePath, $payload, $normalizedItems) {
            $scan = SmartScan::create([
                'user_id'        => $userId,
                'scan_type'      => $scanType,
                'status'         => SmartScan::STATUS_PROCESSED,
                'image_path'     => $imagePath,
                'extracted_data' => $payload,
                'confidence'     => $payload['confidence'] ?? 0,
            ]);

            foreach ($normalizedItems as $item) {
                $match = $this->matchItem($item, $userId);

                SmartScanItem::create(array_merge($item, [
                    'smart_scan_id'      => $scan->id,
                    'matched_master_id'  => $match['master_id'] ?? null,
                    'matched_product_id' => $match['product_id'] ?? null,
                    'match_source'       => $match['source'] ?? null,
                    'retail_price'       => $match['product_price'] ?? null,
                ]));
            }

            return $scan;
        });
    }

    /**
     * Drug Master / tenant product matching following the required priority
     * order: barcode → name → scientific name → strength → dosage form →
     * manufacturer. Read-only, tenant product matches are scoped to $userId.
     */
    public function matchItem(array $item, int $userId): array
    {
        $name = (string) ($item['name'] ?? '');
        $barcode = $this->normalizeBarcode((string) ($item['barcode'] ?? ''));
        $normName = $this->normalize($name);

        $master = null;
        $source = null;

        // 1. barcode (strongest, exact)
        if ($barcode !== '') {
            $master = DrugMasterProduct::active()->where('barcode', $barcode)->first();
            if ($master) {
                $source = 'drug_master_barcode';
            }
        }

        // 2. name / scientific name exact
        if (!$master && $normName !== '') {
            $master = DrugMasterProduct::active()
                ->where(function ($q) use ($normName, $name) {
                    $q->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
                        ->orWhereRaw('LOWER(name) = ?', [$normName])
                        ->orWhereRaw('LOWER(scientific_name) = ?', [mb_strtolower($name)])
                        ->orWhereRaw('LOWER(scientific_name) = ?', [$normName]);
                })
                ->first();
            if ($master) {
                $source = 'drug_master_name';
            }
        }

        // 3. scored fuzzy over name + scientific_name
        if (!$master && $normName !== '') {
            $candidates = DrugMasterProduct::active()
                ->where(function ($q) use ($normName) {
                    $tokens = preg_split('/\s+/u', $normName);
                    $tokens = array_values(array_filter($tokens, fn ($t) => mb_strlen($t) >= 4));
                    if ($tokens === []) {
                        $q->whereRaw('1 = 0');
                        return;
                    }
                    foreach ($tokens as $t) {
                        $q->orWhere('name', 'like', "%{$t}%")
                            ->orWhere('scientific_name', 'like', "%{$t}%");
                    }
                })
                ->limit(250)
                ->get();

            $best = null;
            $bestScore = 0.0;
            foreach ($candidates as $cand) {
                $score = max(
                    $this->similarity($normName, $this->normalize($cand->name)),
                    $this->similarity($normName, $this->normalize((string) $cand->scientific_name)),
                );
                if ($score > $bestScore) {
                    $bestScore = $score;
                    $best = $cand;
                }
            }
            if ($best && $bestScore >= self::MIN_MATCH_SCORE) {
                $master = $best;
                $source = 'drug_master_fuzzy';
            }
        }

        // 4. strength + dosage form + manufacturer consistency on the fuzzy pick
        if ($master) {
            $strength = $this->normalize((string) ($item['strength'] ?? ''));
            $dosage = $this->normalize((string) ($item['dosage_form'] ?? ''));
            $maker = $this->normalize((string) ($item['manufacturer'] ?? ''));
            if ($strength !== '' && $this->normalize((string) $master->strength) === $strength) {
                // signal confirmed
            }
            if (
                ($strength !== '' && $this->normalize((string) $master->strength) !== '') &&
                $this->normalize((string) $master->strength) !== $strength
            ) {
                $master = null;
            } elseif (
                ($dosage !== '' && $this->normalize((string) $master->dosage_form) !== '') &&
                $this->normalize((string) $master->dosage_form) !== $dosage
            ) {
                $master = null;
            } elseif (
                ($maker !== '' && $this->normalize((string) $master->manufacturer) !== '') &&
                $this->normalize((string) $master->manufacturer) !== $maker
            ) {
                $master = null;
            }
        }

        // 5. tenant product match (same pharmacy's own catalog)
        // An exact barcode is authoritative. Never let a text-name OR match
        // shadow a different product carrying that barcode.
        $product = $this->findTenantProduct($userId, $name, $barcode);

        return [
            'master_id'  => $master?->id ?? null,
            'product_id' => $product?->id ?? null,
            'product_price' => $product?->price,
            'source'     => $source ?: ($product ? 'tenant_product' : 'none'),
        ];
    }

    /** Exact, tenant-scoped barcode lookup for the photo scanner. */
    public function identifyBarcode(int $userId, string $rawBarcode): array
    {
        $barcode = $this->normalizeBarcode($rawBarcode);
        if ($barcode === '') {
            return ['barcode' => '', 'product' => null, 'reference' => null];
        }

        $codes = [$barcode];
        if (ctype_digit($barcode)) {
            $length = strlen($barcode);
            if ($length === 12) {
                $codes = [$barcode, '0' . $barcode, '00' . $barcode];
            } elseif ($length === 13 && str_starts_with($barcode, '0')) {
                $codes = [$barcode, substr($barcode, 1), '0' . $barcode];
            } elseif ($length === 14 && str_starts_with($barcode, '00')) {
                $codes = [$barcode, substr($barcode, 1), substr($barcode, 2)];
            } elseif ($length === 14 && str_starts_with($barcode, '0')) {
                $codes = [$barcode, substr($barcode, 1)];
            }
        }
        $codes = array_values(array_unique($codes));

        $product = null;
        $master = null;
        foreach ($codes as $candidate) {
            $product = Product::where('user_id', $userId)->where('barcode', $candidate)->first();
            if (!$product) {
                $productId = InventoryBatch::where('barcode', $candidate)
                    ->whereHas('product', fn ($q) => $q->where('user_id', $userId))
                    ->value('product_id');
                if ($productId) $product = Product::where('user_id', $userId)->find($productId);
            }
            if (!$product) {
                $inventory = PharmacyInventory::with('product')
                    ->where('pharmacy_id', $userId)
                    ->where('barcode', $candidate)
                    ->first();
                if ($inventory?->product && (int) $inventory->product->user_id === $userId) {
                    $product = $inventory->product;
                }
            }
            if ($product) break;
        }

        foreach ($codes as $candidate) {
            $master = DrugMasterProduct::active()->where('barcode', $candidate)->first();
            if ($master) break;
        }

        return [
            'barcode' => $barcode,
            'product' => $product ? [
                'id' => $product->id,
                'name' => $product->name,
                'scientific_name' => $product->scientific_name,
                'price' => $product->price,
                'barcode' => $product->barcode,
            ] : null,
            'reference' => $master ? [
                'name' => $master->name,
                'scientific_name' => $master->scientific_name,
                'strength' => $master->strength,
                'dosage_form' => $master->dosage_form,
                'manufacturer' => $master->manufacturer,
            ] : null,
        ];
    }

    private function findTenantProduct(int $userId, string $name, string $barcode, bool $lock = false): ?Product
    {
        if ($barcode !== '') {
            $query = Product::where('user_id', $userId)->where('barcode', $barcode);
            if ($lock) $query->lockForUpdate();
            $product = $query->first();
            if ($product) return $product;
        }

        $name = trim($name);
        if ($name === '') return null;

        $query = Product::where('user_id', $userId)
            ->where(function ($q) use ($name) {
                $q->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
                    ->orWhereRaw('LOWER(scientific_name) = ?', [mb_strtolower($name)]);
            });
        if ($lock) $query->lockForUpdate();

        return $query->first();
    }

    /**
     * Prescription sell-plan: resolve each scan item against the pharmacy's
     * REAL in-stock inventory (not the master database). Read-only.
     *
     * Returns one entry per item with:
     *  - status 'available'   → batch holds the exact in-stock batch to sell.
     *  - status 'alternative' → alternatives[] lists in-stock batches from
     *    other products that plausibly substitute the prescribed item
     *    (same master product / scientific name / possible_values / name).
     *  - status 'unavailable' → nothing in stock and no plausible substitute.
     *
     * Batches are shaped exactly like the pharmacy POS inventory payload so
     * the frontend can feed them straight into the POS cart.
     *
     * @return array{0:array{item_id:int,name:string,scientific_name:string,quantity:int,status:string,batch:?array,alternatives:array}}
     */
    public function sellPlan(int $scanId, User $user): array
    {
        $scan = SmartScan::with('items')
            ->where('id', $scanId)
            ->where('user_id', $user->id)
            ->firstOrFail();

        $uid = (int) $user->id;
        $plan = [];

        foreach ($scan->items as $item) {
            $name = trim((string) $item->name);
            $sci = trim((string) ($item->scientific_name ?? ''));
            $barcode = trim((string) ($item->barcode ?? ''));

            $entry = [
                'item_id'        => (int) $item->id,
                'name'           => $name,
                'scientific_name'=> $sci,
                'quantity'       => max((int) $item->quantity, 1),
                'status'         => 'unavailable',
                'batch'          => null,
                'alternatives'   => [],
            ];

            // 1) direct in-stock batch for the identified product(s):
            //    matched_product_id, exact tenant product, or same master.
            $targetIds = [];
            if ((int) $item->matched_product_id > 0) {
                $targetIds[] = (int) $item->matched_product_id;
            }
            if ($name !== '' || $barcode !== '') {
                $product = Product::where('user_id', $uid)
                    ->where(function ($q) use ($name, $barcode) {
                        if ($name !== '') {
                            $q->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
                                ->orWhereRaw('LOWER(scientific_name) = ?', [mb_strtolower($name)]);
                        }
                        if ($barcode !== '') {
                            $q->orWhere('barcode', $barcode);
                        }
                    })
                    ->first();
                if ($product) {
                    $targetIds[] = (int) $product->id;
                }
            }
            if ((int) $item->matched_master_id > 0) {
                $targetIds = array_merge(
                    $targetIds,
                    Product::where('user_id', $uid)
                        ->where('master_product_id', (int) $item->matched_master_id)
                        ->pluck('id')
                        ->map(fn ($pid) => (int) $pid)
                        ->all()
                );
            }

            foreach (array_unique(array_filter($targetIds)) as $productId) {
                $batch = $this->inStockBatchOfProduct((int) $productId, $uid);
                if ($batch) {
                    $entry['status'] = 'available';
                    $entry['batch'] = $this->shapeBatch($batch);
                    break;
                }
            }

            if ($entry['status'] === 'unavailable') {
                $alternatives = $this->alternativeBatches($item, $uid);
                if ($alternatives !== []) {
                    $entry['status'] = 'alternative';
                    $entry['alternatives'] = $alternatives;
                }
            }

            $plan[] = $entry;
        }

        return $plan;
    }

    /**
     * Create ONE restock-purchase notification per unknown/OOS prescription
     * item. Deduped within a 24h window so repeated sells don't spam the
     * notifications stream. Unknown item ids are ignored (server-authoritative).
     *
     * @return array{created:int}
     */
    public function recordRestockRequests(int $scanId, User $user, array $itemIds): array
    {
        $scan = SmartScan::with('items')
            ->where('id', $scanId)
            ->where('user_id', $user->id)
            ->firstOrFail();

        $owned = $scan->items->keyBy('id');
        $created = 0;

        foreach ($itemIds as $rawId) {
            $item = $owned->get((int) $rawId);
            if (!$item) {
                continue;
            }

            $message = 'المنتج «' . $item->name . '» غير متوفر في مخزونك ويُطلب من الزبائن — يُنصح بتأمينه.';

            $recent = $user->notifications()
                ->whereRaw('json_extract(data, "$.message") LIKE ?', ['%' . $message . '%'])
                ->where('created_at', '>=', now()->subHours(24))
                ->exists();

            if ($recent) {
                continue;
            }

            $user->notify(new AppNotification(
                'restock_request',
                'طلب شراء',
                $message,
                '/pharmacy/inventory'
            ));
            $created++;
        }

        return ['created' => $created];
    }

    /**
     * Earliest-expiry in-stock inventory row for a product (FIFO, same as POS).
     */
    protected function inStockBatchOfProduct(int $productId, int $pharmacyId): ?PharmacyInventory
    {
        return PharmacyInventory::where('pharmacy_id', $pharmacyId)
            ->where('product_id', $productId)
            ->where('stock_quantity', '>', 0)
            ->orderBy('expiry_date')
            ->orderBy('id')
            ->first();
    }

    /**
     * In-stock candidates that plausibly substitute a prescribed item.
     * Grounded criteria: same master product → same scientific name →
     * possible_values → name/scientific containment (loose). Scored, capped.
     */
    protected function alternativeBatches(SmartScanItem $item, int $pharmacyId): array
    {
        $sci = $this->normalize((string) ($item->scientific_name ?? ''));
        $name = $this->normalize((string) ($item->name ?? ''));
        $masterId = (int) ($item->matched_master_id ?? 0);
        $possible = array_values(array_filter(array_map(
            fn ($v) => $this->normalize((string) $v),
            (array) ($item->possible_values ?? [])
        )));

        $rows = PharmacyInventory::where('pharmacy_id', $pharmacyId)
            ->where('stock_quantity', '>', 0)
            ->with('product')
            ->orderBy('expiry_date')
            ->orderBy('id')
            ->get();

        $scored = [];
        foreach ($rows as $inv) {
            $product = $inv->product;
            if (!$product) {
                continue;
            }
            $pid = (int) $product->id;
            if (isset($scored[$pid])) {
                continue; // keep the earliest-expiry batch per product
            }

            $pName = $this->normalize((string) $product->name);
            $pSci = $this->normalize((string) $product->scientific_name);
            $score = 0;

            if ($masterId > 0 && (int) $product->master_product_id === $masterId) {
                $score = max($score, 90);
            }
            if ($sci !== '' && $pSci === $sci) {
                $score = max($score, 88);
            }
            foreach ($possible as $pv) {
                if ($pv !== '' && ($pName === $pv || $pSci === $pv)) {
                    $score = max($score, 86);
                    break;
                }
            }
            if ($name !== '') {
                if (str_contains($pName, $name) || str_contains($name, $pName)) {
                    $score = max($score, 72);
                } elseif ($sci === '') {
                    $tokens = preg_split('/\s+/u', $name, -1, PREG_SPLIT_NO_EMPTY) ?: [];
                    $tokens = array_values(array_filter($tokens, fn ($t) => mb_strlen($t) >= 4));
                    foreach ($tokens as $t) {
                        if (str_contains($pName, $t) || ($pSci !== '' && str_contains($pSci, $t))) {
                            $score = max($score, 60);
                            break;
                        }
                    }
                }
                if ($sci !== '' && $pName !== '' && str_contains($pName, $sci)) {
                    $score = max($score, 68);
                }
            }

            if ($score >= 60) {
                $scored[$pid] = ['score' => $score, 'batch' => $inv];
            }
        }

        uasort($scored, fn ($a, $b) => $b['score'] <=> $a['score']);
        $top = array_slice($scored, 0, 3, true);

        return array_values(array_map(
            fn ($entry) => $this->shapeBatch($entry['batch']),
            $top
        ));
    }

    /**
     * Shape an inventory row into the exact payload the pharmacy POS consumes
     * (bonus attached, units attached to product, Y-m-d expiry).
     */
    protected function shapeBatch(PharmacyInventory $inv): array
    {
        $inv->loadMissing('product.units');
        $product = $inv->product;
        $rule = $product ? $this->bonusService->resolveRule($product, Auth::id()) : null;

        return [
            'id'                     => (int) $inv->id,
            'product_id'             => (int) ($inv->product_id ?? 0),
            'product'                => $product,
            'batch_number'           => $inv->batch_number,
            'expiry_date'            => $inv->expiry_date?->format('Y-m-d'),
            'stock_quantity'         => (int) $inv->stock_quantity,
            'retail_price'           => $inv->retail_price,
            'cost_price'             => $inv->cost_price,
            'discount_percent'       => $inv->discount_percent,
            'minimum_stock_threshold'=> $inv->minimum_stock_threshold,
            'units'                  => $product?->units ?? [],
            'bonus'                  => $rule ? ['buy' => $rule['buy'], 'get' => $rule['get']] : null,
        ];
    }

    /**
     * ATOMIC + IDEMPOTENT confirmation of a scan review.
     *
     * Contract:
     *  - LockForUpdate on the scan row serializes concurrent requests; the
     *    second request observes the confirmed state and cannot re-add.
     *  - All requested item ids must belong to THIS scan (403 otherwise).
     *  - The plan cap is validated against the FULL confirmation BEFORE any
     *    write. A violation aborts with zero writes (403).
     *  - Prescription scans are analysis-only and never commit to inventory.
     *  - The commit point is a conditional status transition; if it returns
     *    no rows everything in the transaction throws -> full rollback.
     *
     * @return array{status:string, added:int, existing:int, created_products:int}
     */
    public function confirmScan(int $scanId, array $requestLines, User $user): array
    {
        $requestedIds = array_values(array_unique(array_map(
            fn ($line) => (int) (is_array($line) ? ($line['id'] ?? 0) : 0),
            $requestLines
        )));
        $requestedIds = array_values(array_filter($requestedIds, fn ($id) => $id > 0));

        if ($requestedIds === [] || count($requestedIds) !== count($requestLines)) {
            throw new SmartScanException('لم يتم تحديد عناصر صالحة للتأكيد.', 422, 'invalid_items');
        }

        return DB::transaction(function () use ($scanId, $requestedIds, $requestLines, $user) {
            // Serialize per-tenant SmartScan writers so plan-cap math is race-free.
            User::query()->whereKey($user->id)->lockForUpdate()->first();

            // Re-read the scan under lock: two concurrent confirms can never
            // both observe the pre-confirmed status.
            $locked = SmartScan::query()->whereKey($scanId)->lockForUpdate()->first();
            if (!$locked || (int) $locked->user_id !== (int) $user->id) {
                throw new SmartScanException('المسح غير موجود.', 404, 'not_found');
            }

            if ($locked->status === SmartScan::STATUS_CONFIRMED) {
                return [
                    'status' => 'already_confirmed',
                    'added' => 0,
                    'existing' => 0,
                    'created_products' => 0,
                ];
            }

            if (!in_array($locked->status, [SmartScan::STATUS_PROCESSED, SmartScan::STATUS_DRAFT], true)) {
                throw new SmartScanException('لا يمكن تأكيد هذا المسح في حالته الحالية.', 409, 'state');
            }

            if ($locked->scan_type === SmartScan::TYPE_PRESCRIPTION) {
                throw new SmartScanException(
                    'قراءة الوصفة الطبية ميزة تحليل واستعراض فقط — لا تُضاف إلى المخزون.',
                    422,
                    'prescription_analysis_only'
                );
            }

            // Server-authoritative item rows; ids not owned by this scan are rejected.
            $rows = $locked->items()->whereIn('id', $requestedIds)->get()->keyBy('id');
            if ($rows->count() !== count($requestedIds)) {
                throw new SmartScanException('بعض العناصر لا تنتمي لهذا المسح.', 403, 'not_owned');
            }

            $overrides = collect($requestLines)->keyBy(fn ($l) => (int) (is_array($l) ? ($l['id'] ?? 0) : 0));

            // ── Preflight: resolve products & count NEW products required ──
            $plan = [];
            $newProductCount = 0;
            $seenNew = [];

            foreach ($requestedIds as $id) {
                $row = $rows->get($id);
                $ov = $overrides->get($id);
                if (!$row) {
                    continue;
                }

                $ov = is_array($ov) ? $ov : [];
                $name = trim((string) ($ov['name'] ?? $row->name));
                $barcode = $this->normalizeBarcode((string) ($ov['barcode'] ?? $row->barcode ?? ''));
                $quantity = (int) ($ov['quantity'] ?? $row->quantity ?? 0);
                $expiry = $this->cleanDate($ov['expiry_date'] ?? $row->expiry_date?->toDateString());

                if ($name === '') {
                    throw new SmartScanException('اكتب اسم الدواء قبل التأكيد.', 422, 'name_required');
                }
                if ($quantity < 1 || $quantity > 100000) {
                    throw new SmartScanException('راجع كمية كل صنف؛ الكمية غير المقروءة لا تتحول تلقائياً إلى واحد.', 422, 'quantity_required');
                }
                if ($user->role === 'drug_store' && !$expiry) {
                    throw new SmartScanException('أدخل تاريخ انتهاء كل دفعة للمذخر قبل إضافتها للمخزون.', 422, 'expiry_required');
                }
                if ($expiry && $expiry < now()->toDateString()) {
                    throw new SmartScanException('تاريخ الانتهاء أقدم من اليوم. لا يمكن إضافة دفعة منتهية.', 422, 'expired_batch');
                }

                $product = $this->findTenantProduct((int) $user->id, $name, $barcode);
                $key = $barcode !== '' ? 'barcode:' . $barcode : mb_strtolower($this->normalize($name));
                $retailPrice = array_key_exists('retail_price', $ov)
                    ? $this->toNumber($ov['retail_price'])
                    : $this->toNumber($row->retail_price);
                if ($user->role === 'drug_store' && !$product && $retailPrice <= 0) {
                    throw new SmartScanException('أدخل سعر البيع للصنف الجديد؛ سعر الفاتورة هو سعر الشراء.', 422, 'retail_price_required');
                }
                if (!$product && !isset($seenNew[$key])) {
                    $seenNew[$key] = true;
                    $newProductCount++;
                }

                $plan[] = [
                    'key'               => $key,
                    'item_id'           => $row->id,
                    'name'              => $name,
                    'barcode'           => $barcode,
                    'scientific_name'   => (string) ($row->scientific_name ?? ''),
                    'matched_master_id' => $row->matched_master_id,
                    'quantity'          => $quantity,
                    'price'             => max($this->toNumber($ov['price'] ?? $row->price ?? 0), 0),
                    'retail_price'      => $retailPrice,
                    'batch_number'      => trim((string) ($ov['batch_number'] ?? $row->batch_number ?? '')),
                    'expiry_date'       => $expiry,
                    'will_create'       => $product === null,
                ];
            }

            // Plan cap check BEFORE a single write.
            $limit = PlanLimits::limitFor($user, 'max_products');
            if ($limit !== null) {
                $current = (int) Product::where('user_id', $user->id)->count();
                if ($current + $newProductCount > $limit) {
                    throw new SmartScanException(
                        'يتجاوز هذا التأكيد حد خطتك للمنتجات (' . $limit . ' منتجاً). لم تتم أي إضافة.',
                        403,
                        'plan_limit'
                    );
                }
            }

            // ── All-or-nothing write phase ──
            $added = 0;
            $existing = 0;
            $createdProducts = 0;
            $createdCache = [];

            foreach ($plan as $entry) {
                $product = null;

                if (!$entry['will_create']) {
                    $product = $this->findTenantProduct((int) $user->id, $entry['name'], $entry['barcode'], true);
                }

                if (!$product && isset($createdCache[$entry['key']])) {
                    $product = $createdCache[$entry['key']];
                }

                if (!$product) {
                    $product = Product::create([
                        'user_id'           => $user->id,
                        'master_product_id' => $entry['matched_master_id'],
                        'name'              => $entry['name'],
                        'scientific_name'   => $entry['scientific_name'] !== '' ? $entry['scientific_name'] : $entry['name'],
                        'barcode'           => $entry['barcode'] !== '' ? $entry['barcode'] : null,
                        // Product.price is the drug-store selling price. The
                        // invoice price is purchase cost and must not be sold at.
                        'price'             => $user->role === 'drug_store' ? $entry['retail_price'] : $entry['price'],
                        'quantity'          => 0,
                        'expiry_date'       => $entry['expiry_date'],
                        'min_stock_threshold' => 10,
                    ]);
                    $createdCache[$entry['key']] = $product;
                    $createdProducts++;

                    if ($entry['matched_master_id']) {
                        $master = DrugMasterProduct::find($entry['matched_master_id']);
                        if ($master) {
                            DrugMasterProduct::assimilateBarcode($master, $entry['barcode']);
                        }
                    }
                }

                $batch = $entry['batch_number'] !== ''
                    ? $entry['batch_number']
                    : ('SCAN-' . $scanId . '-' . $entry['item_id']);
                $expiry = $entry['expiry_date'];

                if ($user->role === 'drug_store') {
                    $batchQuery = InventoryBatch::where('product_id', $product->id)
                        ->where('batch_number', $batch)
                        ->whereDate('expiry_date', $expiry)
                        ->whereNull('warehouse_id');
                    $inventory = $batchQuery->lockForUpdate()->first();

                    if ($inventory) {
                        $inventory->increment('quantity', $entry['quantity']);
                        if ($entry['price'] > 0) $inventory->update(['cost_price' => $entry['price']]);
                        $existing++;
                    } else {
                        $inventory = InventoryBatch::create([
                            'product_id' => $product->id,
                            'batch_number' => $batch,
                            'barcode' => $entry['barcode'] ?: null,
                            'quantity' => $entry['quantity'],
                            'expiry_date' => $expiry,
                            'cost_price' => $entry['price'] > 0 ? $entry['price'] : null,
                        ]);
                        $added++;
                    }

                    $product->increment('quantity', $entry['quantity']);
                    if (!$product->expiry_date || $expiry < (string) $product->expiry_date) {
                        $product->update(['expiry_date' => $expiry]);
                    }

                    StockMovement::create([
                        'user_id' => $user->id,
                        'product_id' => $product->id,
                        'inventory_batch_id' => $inventory->id,
                        'type' => 'in',
                        'quantity' => $entry['quantity'],
                        'batch_number' => $batch,
                        'expiry_date' => $expiry,
                        'reference_type' => 'smart_scan',
                        'reference_id' => $scanId,
                        'note' => 'إضافة من فاتورة عبر الماسح الذكي',
                        'created_by' => $user->id,
                    ]);
                    continue;
                }

                // Pharmacy stock is kept as separate batches with cost and retail prices.
                $inventory = PharmacyInventory::where('pharmacy_id', $user->id)
                    ->where('product_id', $product->id)
                    ->where('batch_number', $batch)
                    ->where(function ($q) use ($expiry) {
                        $expiry ? $q->whereDate('expiry_date', $expiry) : $q->whereNull('expiry_date');
                    })
                    ->lockForUpdate()
                    ->first();

                if ($inventory) {
                    $inventory->increment('stock_quantity', $entry['quantity']);
                    if ($entry['price'] > 0) $inventory->update(['cost_price' => $entry['price']]);
                    $existing++;
                } else {
                    PharmacyInventory::create([
                        'pharmacy_id' => $user->id,
                        'product_id' => $product->id,
                        'batch_number' => $batch,
                        'expiry_date' => $expiry,
                        'stock_quantity' => $entry['quantity'],
                        'cost_price' => $entry['price'],
                        'retail_price' => $entry['price'] > 0 ? round($entry['price'] * 1.2, 2) : 0,
                        'minimum_stock_threshold' => 10,
                    ]);
                    $added++;
                }
            }

            // Mark the confirmed lines.
            SmartScanItem::where('smart_scan_id', $locked->id)
                ->whereIn('id', $requestedIds)
                ->update(['is_confirmed' => true]);

            // Commit point: conditional state transition. If it affects no
            // rows a concurrent writer committed first; throw → full rollback.
            $transitioned = SmartScan::query()
                ->whereKey($locked->id)
                ->whereIn('status', [SmartScan::STATUS_PROCESSED, SmartScan::STATUS_DRAFT])
                ->update(['status' => SmartScan::STATUS_CONFIRMED]);

            if ($transitioned !== 1) {
                throw new SmartScanException('تعارض تأكيد متزامن — أعد المحاولة.', 409, 'race');
            }

            return [
                'status'           => 'confirmed',
                'added'            => $added,
                'existing'         => $existing,
                'created_products' => $createdProducts,
            ];
        });
    }

    /**
     * Store the image in the public disk under smart-scans/. Retention is
     * configurable via config('services.smart_scan.retention_hours').
     */
    public function storeImage(\Illuminate\Http\UploadedFile $file): string
    {
        return $file->storeAs(
            'smart-scans',
            'scan-' . uniqid() . '-' . time() . '.' . $file->getClientOriginalExtension(),
            'public'
        );
    }

    public function deleteImage(?string $imagePath): void
    {
        if ($imagePath && Storage::disk('public')->exists($imagePath)) {
            Storage::disk('public')->delete($imagePath);
        }
    }

    // ─── Gemini ────────────────────────────────────────────────────────

    /**
     * Ask Gemini for a strict JSON extraction. Every failure mode is guarded
     * and never throws network/Gemini errors into the request cycle.
     *
     * Uses Gemini native structured output (responseMimeType + responseSchema)
     * when enabled; the legacy fence-stripping parser remains as a fallback
     * so a malformed provider response still degrades safely.
     *
     * @return array{json: array|null, text: string, confidence: float}
     */
    private function geminiStructured(string $absolutePath, string $scanType): array
    {
        $apiKey = trim((string) config('services.gemini.key', ''));
        if ($apiKey === '' || !is_file($absolutePath)) {
            Log::warning('SmartScan Gemini not configured', ['api_key_set' => $apiKey !== '', 'file' => is_file($absolutePath)]);

            return ['json' => null, 'text' => '', 'confidence' => 0.0, 'error' => 'config'];
        }

        $prompt = $this->buildPrompt($scanType);
        $metrics = [
            'scan_type'        => $scanType,
            'size_before'      => (int) filesize($absolutePath),
            'size_after'       => (int) filesize($absolutePath),
            'resized'          => false,
            'width'            => null,
            'height'           => null,
            'latency_ms'       => null,
            'retries'          => null,
            'http_status'      => null,
            'success'          => false,
            'document_type'    => null,
        ];

        $startedAt = microtime(true);
        $prepResult = $this->imageProcessor->process($absolutePath);
        $sendPath = $prepResult['path'];
        $metrics['size_after'] = (int) ($prepResult['size_after'] ?? 0);
        $metrics['resized'] = (bool) ($prepResult['resized'] ?? false);
        $metrics['width'] = $prepResult['width'] ?? null;
        $metrics['height'] = $prepResult['height'] ?? null;

        try {
            $mime = ($prepResult['mime'] ?? mime_content_type($sendPath)) ?: 'image/jpeg';
            $base64 = base64_encode((string) file_get_contents($sendPath));
            $model = trim((string) config('services.gemini.model', 'gemini-3.6-flash'));

            $payload = [
                'contents' => [[
                    'role' => 'user',
                    'parts' => [
                        ['text' => $prompt],
                        ['inline_data' => ['mime_type' => $mime, 'data' => $base64]],
                    ],
                ]],
                'generationConfig' => [
                    'temperature' => 0.1,
                    'maxOutputTokens' => 8192,
                ],
            ];

            if ((bool) config('services.gemini.response_json', true)) {
                $payload['generationConfig']['responseMimeType'] = 'application/json';
            }
            if ((bool) config('services.gemini.response_schema', false)) {
                $payload['generationConfig']['responseSchema'] = $this->responseSchema();
            }

            $response = $this->sendWithRetry($payload, $model, $apiKey);

            $metrics['http_status'] = $response['status'];
            $metrics['retries'] = $response['retries'];
            $metrics['latency_ms'] = (int) round(($response['latency'] ?? 0) * 1000);

            if ($response['ok'] === false) {
                $failReason = match (true) {
                    (int) ($response['status'] ?? 0) === 429 => 'quota',
                    (int) ($response['status'] ?? 0) === 0    => 'network',
                    (int) ($response['status'] ?? 0) >= 500   => 'api',
                    default                                   => 'api',
                };

                Log::warning('SmartScan Gemini failed', [
                    'status'   => $response['status'],
                    'body'     => $response['body'] ?? null,
                    'retries'  => $response['retries'],
                    'scan_type' => $scanType,
                ]);

                return ['json' => null, 'text' => '', 'confidence' => 0.0, 'error' => $failReason];
            }

            $text = $this->concatCandidateText((array) ($response['json'] ?? []));
            if ($text === '') {
                $metrics['success'] = true;

                $this->logMetrics($metrics, (microtime(true) - $startedAt) * 1000);

                return ['json' => null, 'text' => '', 'confidence' => 0.0];
            }

            $json = $this->extractJson($text);
            $metrics['document_type'] = is_array($json) ? ($json['document_type'] ?? null) : null;
            $metrics['success'] = is_array($json);

            $this->logMetrics($metrics, (microtime(true) - $startedAt) * 1000);

            return [
                'json' => $json,
                'text' => $text,
                'confidence' => is_array($json)
                    ? $this->toConfidence($json['confidence'] ?? $this->inferConfidence($json))
                    : 0.0,
            ];
        } catch (\Throwable $e) {
            $this->logMetrics($metrics, (microtime(true) - $startedAt) * 1000);
            Log::warning('SmartScan Gemini exception', ['error' => $e->getMessage(), 'scan_type' => $scanType]);

            return ['json' => null, 'text' => '', 'confidence' => 0.0, 'error' => 'api'];
        } finally {
            if (($prepResult['path'] ?? null) !== null && ($prepResult['path'] ?? null) !== $absolutePath) {
                @unlink($prepResult['path']);
            }
        }
    }

    /**
     * Concatenate candidate part texts into one raw string (partial readings
     * compensate each other).
     */
    private function concatCandidateText(array $json): string
    {
        $text = '';
        foreach ((array) data_get($json, 'candidates', []) as $candidate) {
            $t = trim((string) data_get($candidate, 'content.parts.0.text', ''));
            if ($t !== '') {
                $text .= $t . "\n";
            }
        }

        return trim($text);
    }

    /**
     * POST the payload to Gemini with a single bounded retry for transient
     * failures (429 / 5xx / network). Validation errors and other 4xx are
     * never retried.
     *
     * @return array{ok:bool,status:int,json:array|null,body:string|null,retries:int,latency:float}
     */
    private function sendWithRetry(array $payload, string $model, string $apiKey): array
    {
        $timeout = max(1, (int) config('services.gemini.timeout', 90));
        $maxRetries = max(0, (int) config('services.gemini.retries', self::MAX_RETRIES));
        $retryBaseMs = max(0, (int) config('services.gemini.retry_delay_ms', 1000));
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent";

        $retries = 0;
        $latencyStart = microtime(true);
        $lastStatus = null;
        $lastJson = [];

        for ($attempt = 0; $attempt <= $maxRetries; $attempt++) {
            if ($attempt > 0) {
                // Bounded backoff; for 429 respect the provider's RetryInfo.
                $delayUs = $retryBaseMs * 1000 * $attempt;
                if ($lastStatus === 429) {
                    $rd = data_get($lastJson, 'error.details.0.retryDelay', '');
                    if (is_string($rd) && preg_match('/^([0-9]+(?:\.[0-9]+)?)s$/', $rd, $m)) {
                        $delayUs = min((int) round((float) $m[1] * 1000), 20000) * 1000;
                    }
                }
                usleep(max($delayUs, 0) + 1);
            }

            try {
                $response = Http::withHeaders(['x-goog-api-key' => $apiKey])->timeout($timeout)
                    ->withHeaders(['Content-Type' => 'application/json'])
                    ->post($url, $payload);
            } catch (\Throwable $e) {
                // Network hiccups are transient; a retry is allowed.
                if ($retries < $maxRetries) {
                    $retries++;
                    $lastStatus = 0;
                    $lastJson = [];
                    continue;
                }

                return ['ok' => false, 'status' => 0, 'json' => null, 'body' => 'network error', 'retries' => $retries, 'latency' => microtime(true) - $latencyStart];
            }

            $status = $response->status();
            $lastStatus = $status;
            $lastJson = $response->json() ?? [];

            // Success.
            if ($response->successful()) {
                return ['ok' => true, 'status' => $status, 'json' => $response->json(), 'body' => $response->body(), 'retries' => $retries, 'latency' => microtime(true) - $latencyStart];
            }

            // Retry only transient 429/5xx.
            if ($status === 429 || $status >= 500) {
                if ($retries < $maxRetries) {
                    $retries++;
                    continue;
                }
            }

            return ['ok' => false, 'status' => $status, 'json' => null, 'body' => $response->body(), 'retries' => $retries, 'latency' => microtime(true) - $latencyStart];
        }

        // Unreachable; defensive.
        return ['ok' => false, 'status' => 0, 'json' => null, 'body' => null, 'retries' => $retries, 'latency' => microtime(true) - $latencyStart];
    }

    /**
     * Gemini native structured-output schema. Mirrors the JSON contract the
     * prompt already dictates so normalizeItems() sees the same shape. No
     * patient data, no API key.
     */
    private function responseSchema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'document_type' => ['type' => 'string'],
                'confidence' => ['type' => 'number', 'description' => '0-100 how sure of the reading overall'],
                'fields' => [
                    'type' => 'object',
                    'description' => 'free-form document fields (supplier, invoice no, date, patient, doctor, totals, ...) with per-field value/source/confidence/possible_values as instructed in the prompt',
                ],
                'items' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'name' => ['type' => 'string'],
                            'scientific_name' => ['type' => 'string'],
                            'strength' => ['type' => 'string'],
                            'dosage_form' => ['type' => 'string'],
                            'manufacturer' => ['type' => 'string'],
                            'barcode' => ['type' => 'string'],
                            'batch_number' => ['type' => 'string'],
                            'expiry_date' => ['type' => 'string'],
                            'quantity' => ['type' => 'number'],
                            'price' => ['type' => 'number'],
                            'source' => ['type' => 'string', 'enum' => ['printed', 'handwritten', 'uncertain']],
                            'confidence' => ['type' => 'number'],
                            'possible_values' => ['type' => 'array', 'items' => ['type' => 'string']],
                        ],
                    ],
                ],
            ],
            'required' => ['document_type', 'confidence', 'fields', 'items'],
        ];
    }

    /**
     * Terse metrics log — timing, payload deltas, retry/status. Intentionally
     * excludes raw text, patient data and the API key.
     */
    private function logMetrics(array $metrics, float $processingMs): void
    {
        Log::info('SmartScan Gemini metrics', array_merge($metrics, [
            'processing_ms' => (int) round($processingMs),
        ]));
    }

    private function buildPrompt(string $scanType): string
    {
        $head = "You are DAWMAK SMART SCAN, a pharmaceutical document extraction assistant for Iraqi pharmacies.\n"
            . "You receive ONE photograph of a pharmaceutical document. Obey these rules strictly:\n"
            . "- Read ONLY what is visibly present in the image. Never invent text.\n"
            . "- Never infer a medication, dose or product that is not literally on the page.\n"
            . "- Preserve the original spelling exactly (English and Arabic). Do not translate.\n"
            . "- For every text field that is handwritten or hard to read, report its source and lower its confidence; if you cannot decide between plausible values, put candidates into possible_values.\n"
            . "- Return ONLY a single valid JSON object. No markdown fences, no commentary.\n";

        $perType = match ($scanType) {
            SmartScan::TYPE_INVOICE => "- This is a PURCHASE INVOICE. Extract supplier name, invoice number, date, currency, subtotal, grand total.\n"
                . "- items[] per line: name, quantity (number of invoice units/boxes as printed; do not convert to tablets per box and do not multiply by pack size), price (purchase cost per one invoice unit, not line total), batch_number, expiry_date, barcode.\n"
                . "- Keep quantity null when unreadable or absent; never assume 1. Keep expiry_date null unless printed. Never invent values. Preserve the printed currency in fields.currency.",
            SmartScan::TYPE_INVENTORY => "- This is an INVENTORY/SHELF STOCK LIST or stock count sheet. Extract pharmacy/branch name, date, and a list of products seen.\n"
                . "- items[] per line: name, quantity (count or stock qty), strength, dosage_form, manufacturer as printed.",
            SmartScan::TYPE_RECEIPT => "- This is a SALES RECEIPT. Extract receipt number, date, cashier/employee if visible, total.\n"
                . "- items[] per line: name, quantity, price, barcode.",
            SmartScan::TYPE_PRESCRIPTION => "- This is a MEDICAL PRESCRIPTION. Extract patient name, doctor name, date, hospital/clinic.\n"
                . "- items[] per medication prescribed: name (brand AND/OR generic as printed), strength, dosage_instructions/dosage as written, frequency, duration, quantity, refills.\n"
                . "- Every medication item MUST report source as one of: printed | handwritten | uncertain. Handwritten drugs are never certain.",
            default => "- items[] per line: name, quantity, price.",
        };

        $schema = "- JSON shape (all keys optional except where marked REQUIRED):\n"
            . "{\n"
            . "  \"document_type\": string,\n"
            . "  \"confidence\": number from 0 to 100 (how sure you are of this reading overall),\n"
            . "  \"fields\": { key: {value, source (printed|handwritten|uncertain), confidence, possible_values?} },\n"
            . "  \"items\": [\n"
            . "    {\n"
            . "      \"name\": REQUIRED string,\n"
            . "      \"scientific_name\": string|null,\n"
            . "      \"strength\": string|null,\n"
            . "      \"dosage_form\": string|null,\n"
            . "      \"manufacturer\": string|null,\n"
            . "      \"barcode\": string|null,\n"
            . "      \"quantity\": number|null,\n"
            . "      \"price\": number|null,\n"
            . "      \"batch_number\": string|null,\n"
            . "      \"expiry_date\": string|null (YYYY-MM-DD),\n"
            . "      \"source\": \"printed\"|\"handwritten\"|\"uncertain\",\n"
            . "      \"confidence\": number 0-100,\n"
            . "      \"possible_values\": array|null\n"
            . "    }\n"
            . "  ]\n"
            . "}\n";

        return $head . $perType . "\n" . $schema;
    }

    private function extractJson(string $text): ?array
    {
        $t = trim($text);
        $t = preg_replace('/^```(?:json)?\s*/i', '', $t);
        $t = preg_replace('/```\s*$/', '', $t);
        $t = trim($t);

        $start = strpos($t, '{');
        $end = strrpos($t, '}');
        if ($start === false || $end === false || $end <= $start) {
            return null;
        }

        $json = json_decode(substr($t, $start, $end - $start + 1), true);
        return is_array($json) ? $json : null;
    }

    // ─── Helpers ───────────────────────────────────────────────────────

    private function clean(string $value): string
    {
        return str_replace(["\u{2066}", "\u{2067}", "\u{2068}", "\u{2069}", "\u{200E}", "\u{200F}", "\u{FEFF}"], '', trim($value));
    }

    private function normalizeBarcode(string $value): string
    {
        $value = $this->clean($value);
        $hasSymbologyPrefix = preg_match('/^\](?:C1|d2|Q3)/i', $value) === 1;
        $hasGroupSeparator = str_contains($value, "\x1D");
        $value = preg_replace('/^\](?:C1|d2|Q3)/i', '', $value) ?? $value;
        $value = str_replace("\x1D", '', $value);

        // GS1 AI 01 identifies the next 14 digits as the GTIN. The AI is
        // metadata and must not be sent as part of the product barcode.
        if (preg_match('/^01(\d{14})/', $value, $match) && ($hasSymbologyPrefix || $hasGroupSeparator || strlen($value) > 14)) {
            return $match[1];
        }

        return trim($value);
    }

    private function toNumber(mixed $value): float
    {
        if (is_int($value) || is_float($value)) {
            return is_finite((float) $value) ? (float) $value : 0.0;
        }

        if (!is_string($value)) return 0.0;

        $digits = ['٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9',
            '۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9'];
        $value = strtr($value, $digits);
        $value = str_replace(['٫', '−', '٬', '،'], ['.', '-', ',', ','], $value);
        $value = preg_replace('/[\s\x{00A0}\x{200E}\x{200F}\x{2066}-\x{2069}]+/u', '', $value) ?? '';
        $value = preg_replace('/(?<=\d),(?=\d{3}(?:\D|$))/', '', $value) ?? $value;
        $value = str_replace(',', '.', $value);
        if (!preg_match('/-?\d+(?:\.\d+)?/', $value, $match)) return 0.0;

        $number = (float) $match[0];
        return is_finite($number) ? $number : 0.0;
    }

    private function toQuantity(mixed $value): int
    {
        if ($value === null || $value === '') return 0;
        $quantity = (int) floor($this->toNumber($value));
        return min(max($quantity, 0), 100000);
    }

    private function cleanDate(mixed $value): ?string
    {
        if ($value === null || $value === '' || $value === false) {
            return null;
        }
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d');
        }
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        $parsed = strtotime($value);
        if ($parsed === false) {
            return null;
        }
        $date = date('Y-m-d', $parsed);
        $year = (int) substr($date, 0, 4);
        if ($year < 1990 || $year > 2100) {
            return null;
        }
        return $date;
    }

    private function startOfDayOffset(): string
    {
        return now()->addYears(3)->toDateString();
    }

    private function toConfidence(mixed $value): float
    {
        if (is_array($value) && isset($value['confidence'])) {
            $value = $value['confidence'];
        }
        $v = is_numeric($value) ? (float) $value : 0.0;
        return min(max(round($v), 0), 100);
    }

    private function inferConfidence(array $json): float
    {
        $confidences = [];
        foreach ((array) ($json['items'] ?? []) as $item) {
            if (is_array($item) && isset($item['confidence']) && is_numeric($item['confidence'])) {
                $confidences[] = (float) $item['confidence'];
            }
        }
        if ($confidences === []) {
            return 0.0;
        }
        return min(100, round(array_sum($confidences) / count($confidences)));
    }

    private function normalizeSource(mixed $source): string
    {
        $s = strtolower((string) $source);
        if ($s === 'handwritten' || $s === 'manual' || $s === 'writing') {
            return 'handwritten';
        }
        if ($s === 'printed' || $s === 'print') {
            return 'printed';
        }
        return 'uncertain';
    }

    private function isUncertain(float $confidence, string $source): bool
    {
        return $source === 'handwritten' || $source === 'uncertain' || $confidence < 60;
    }

    private function normalize(string $value): string
    {
        $value = mb_strtolower(trim($value));
        if (function_exists('transliterator_transliterate')) {
            $translated = @transliterator_transliterate('Any-Latin; Latin-ASCII; Lower()', $value);
            if ($translated !== false && $translated !== '') {
                $value = $translated;
            }
        }
        return preg_replace('/[^a-z0-9\p{L}\p{N}]+/u', ' ', $value);
    }

    private function similarity(string $a, string $b): float
    {
        $a = trim($a);
        $b = trim($b);
        if ($a === '' || $b === '') {
            return 0.0;
        }
        if ($a === $b) {
            return 1.0;
        }
        $max = max(mb_strlen($a), mb_strlen($b));
        return $max > 0 ? 1 - (levenshtein($a, $b) / $max) : 0.0;
    }
}
