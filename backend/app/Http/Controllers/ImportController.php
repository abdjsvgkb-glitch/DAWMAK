<?php

namespace App\Http\Controllers;

use App\Models\DrugMasterProduct;
use App\Models\InventoryBatch;
use App\Models\PharmacyInventory;
use App\Models\Product;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Maatwebsite\Excel\Facades\Excel;

class ImportController extends Controller
{
    public function parse(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|file|mimes:csv,txt,xlsx,xls|max:10240',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'errors' => $validator->errors()], 422);
        }

        try {
            [$headers] = $this->readUploadedFile($request->file('file'));

            if (empty($headers)) {
                throw new \RuntimeException('الملف فارغ أو لا يحتوي على صف عناوين.');
            }

            return response()->json([
                'success' => true,
                'headers' => $this->cleanHeaders($headers),
            ]);
        } catch (\Throwable $e) {
            Log::error('Import parse failed', ['error' => $e->getMessage()]);

            return response()->json([
                'success' => false,
                'message' => 'خطأ أثناء قراءة الملف: ' . $e->getMessage(),
            ], 400);
        }
    }

    public function execute(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|file|mimes:csv,txt,xlsx,xls|max:10240',
            'mapping' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'errors' => $validator->errors()], 422);
        }

        try {
            $mapping = $this->decodeMapping($request->input('mapping'));
            [$headers, $rows] = $this->readUploadedFile($request->file('file'));
            $cleanHeaders = $this->cleanHeaders($headers);
            $headerToIndex = array_flip($cleanHeaders);

            $successCount = 0;
            $failedCount = 0;
            $errors = [];

            $user = Auth::user();
            $limitProducts = \App\Services\PlanLimits::limitFor($user, 'max_products');
            $baseProductCount = $limitProducts === null ? null : (int) Product::where('user_id', $user->id)->count();
            $existingProductNames = [];
            $newProductCount = 0;
            if ($limitProducts !== null) {
                $existingProductNames = Product::where('user_id', $user->id)
                    ->pluck('name')
                    ->map(fn ($n) => mb_strtolower(trim((string) $n)))
                    ->flip()
                    ->all();
            }

            foreach ($rows as $lineNumber => $row) {
                if ($this->isEmptyRow($row)) {
                    continue;
                }

                DB::beginTransaction();

                try {
                    $name = $this->getMappedValue($row, $mapping, 'name', $headerToIndex);
                    $price = $this->normalizeNumber($this->getMappedValue($row, $mapping, 'price', $headerToIndex));
                    $quantity = (int) $this->normalizeNumber($this->getMappedValue($row, $mapping, 'quantity', $headerToIndex));
                    $barcode = $this->getMappedValue($row, $mapping, 'barcode', $headerToIndex);
                    $expiryDate = $this->normalizeDate($this->getMappedValue($row, $mapping, 'expiry_date', $headerToIndex));

                    if (!$name || $price <= 0 || $quantity < 0) {
                        throw new \RuntimeException('الاسم والسعر والكمية حقول مطلوبة.');
                    }

                    if ($limitProducts !== null) {
                        $nameKey = mb_strtolower(trim((string) $name));
                        if (!isset($existingProductNames[$nameKey])) {
                            if ($baseProductCount + $newProductCount + 1 > $limitProducts) {
                                throw new \RuntimeException('وصلت إلى حد خطتك في المنتجات (' .
                                    ($baseProductCount + $newProductCount) . '/' . $limitProducts .
                                    ') — قم بالترقية.');
                            }
                            $existingProductNames[$nameKey] = true;
                            $newProductCount++;
                        }
                    }

                    $master = $this->matchOrCreateMasterProduct($name, $barcode, Auth::id());

                    $product = Product::updateOrCreate(
                        ['user_id' => Auth::id(), 'name' => $name],
                        [
                            'master_product_id' => $master ? $master->id : null,
                            'scientific_name' => $name,
                            'price' => $price,
                            'quantity' => $quantity,
                            'bonus_quantity' => 0,
                            'bonus_threshold' => 0,
                            'barcode' => $barcode,
                            'expiry_date' => $expiryDate,
                        ]
                    );

                    InventoryBatch::create([
                        'product_id' => $product->id,
                        'batch_number' => 'IMP-' . now()->format('YmdHis') . '-' . $product->id . '-' . ($lineNumber + 2),
                        'barcode' => $barcode,
                        'quantity' => $quantity,
                        'expiry_date' => $expiryDate,
                    ]);

                    if (Auth::user()->role === 'pharmacy') {
                        $batchNumber = 'IMP-' . now()->format('YmdHis') . '-' . $product->id . '-' . ($lineNumber + 2);
                        $existingInv = PharmacyInventory::where('pharmacy_id', Auth::id())
                            ->where('product_id', $product->id)
                            ->where('batch_number', $batchNumber)
                            ->first();

                        if ($existingInv) {
                            $existingInv->increment('stock_quantity', $quantity);
                        } else {
                            PharmacyInventory::create([
                                'pharmacy_id' => Auth::id(),
                                'product_id' => $product->id,
                                'batch_number' => $batchNumber,
                                'expiry_date' => $expiryDate,
                                'stock_quantity' => $quantity,
                                'retail_price' => $price,
                                'cost_price' => $price,
                                'minimum_stock_threshold' => 10,
                            ]);
                        }
                    }

                    DB::commit();
                    $successCount++;
                } catch (\Throwable $e) {
                    DB::rollBack();
                    $failedCount++;
                    $errors[] = 'السطر ' . ($lineNumber + 2) . ': ' . $e->getMessage();
                    Log::warning('Import row failed', ['line' => $lineNumber + 2, 'error' => $e->getMessage()]);
                }
            }

            return response()->json([
                'success' => true,
                'success_count' => $successCount,
                'failed_count' => $failedCount,
                'errors' => array_slice($errors, 0, 20),
            ]);
        } catch (\Throwable $e) {
            Log::error('Import execute failed', ['error' => $e->getMessage()]);

            return response()->json([
                'success' => false,
                'message' => 'خطأ أثناء الاستيراد: ' . $e->getMessage(),
            ], 400);
        }
    }

    private function readUploadedFile($file): array
    {
        $extension = strtolower($file->getClientOriginalExtension());

        if (in_array($extension, ['csv', 'txt'], true)) {
            return $this->readCsv($file->getPathname());
        }

        $sheet = Excel::toCollection(null, $file)->first();
        if (!$sheet || $sheet->isEmpty()) {
            return [[], []];
        }

        $rows = $sheet
            ->map(fn ($row) => array_map(fn ($value) => is_null($value) ? '' : trim((string) $value), $row->toArray()))
            ->values()
            ->all();

        return [array_shift($rows) ?? [], $rows];
    }

    private function decodeMapping(string $mapping): array
    {
        foreach ([$mapping, stripslashes($mapping)] as $candidate) {
            $decoded = json_decode($candidate, true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }

        throw new \RuntimeException('خريطة الأعمدة غير صالحة. يرجى إعادة ربط الأعمدة والمحاولة مرة ثانية.');
    }

    private function readCsv(string $path): array
    {
        $handle = fopen($path, 'r');
        if ($handle === false) {
            throw new \RuntimeException('تعذر فتح ملف CSV.');
        }

        $rows = [];
        while (($row = fgetcsv($handle)) !== false) {
            $rows[] = array_map(fn ($value) => trim((string) $value), $row);
        }
        fclose($handle);

        return [array_shift($rows) ?? [], $rows];
    }

    private function cleanHeaders(array $headers): array
    {
        return array_map(function ($header, $index) {
            $header = trim((string) $header);
            $header = preg_replace('/^\xEF\xBB\xBF/', '', $header);

            return $header === '' || is_numeric($header) ? 'Column ' . ($index + 1) : $header;
        }, $headers, array_keys($headers));
    }

    private function getMappedValue(array $row, array $mapping, string $field, array $headerToIndex): ?string
    {
        $header = $mapping[$field] ?? null;
        if (!$header || !array_key_exists($header, $headerToIndex)) {
            return null;
        }

        $index = $headerToIndex[$header];
        return isset($row[$index]) ? trim((string) $row[$index]) : null;
    }

    private function normalizeNumber(?string $value): float
    {
        $value = str_replace([',', 'د.ع', 'IQD', '$', ' '], '', (string) $value);
        return is_numeric($value) ? (float) $value : 0.0;
    }

    private function normalizeDate(?string $value): string
    {
        if (!$value) {
            return now()->addYear()->toDateString();
        }

        if (is_numeric($value)) {
            return Carbon::create(1899, 12, 30)->addDays((int) $value)->toDateString();
        }

        try {
            return Carbon::parse($value)->toDateString();
        } catch (\Throwable) {
            return now()->addYear()->toDateString();
        }
    }

    private function isEmptyRow(array $row): bool
    {
        return collect($row)->every(fn ($value) => trim((string) $value) === '');
    }

    /**
     * Resolve the drug-master record for an imported product, creating a new
     * master entry (deduped) when no existing match is found.
     */
    private function matchOrCreateMasterProduct(string $name, ?string $barcode, int $userId): ?DrugMasterProduct
    {
        $barcode = $barcode ? trim($barcode) : null;

        if ($barcode !== '') {
            $byBarcode = DrugMasterProduct::where('barcode', $barcode)->first();
            if ($byBarcode) {
                return $byBarcode;
            }
        }

        $normalizedName = $this->normalizeName($name);

        if ($normalizedName === '') {
            return null;
        }

        $byName = DrugMasterProduct::where('name', $name)->first();
        if ($byName) {
            return $byName;
        }

        $fuzzy = DrugMasterProduct::where(function ($q) use ($name, $normalizedName) {
                $q->where('name', 'like', "%{$name}%")
                    ->orWhere('scientific_name', 'like', "%{$name}%")
                    ->orWhere('name', 'like', "%{$normalizedName}%");
            })
            ->limit(50)
            ->get()
            ->sortByDesc(fn ($m) => $this->nameSimilarity($normalizedName, $this->normalizeName($m->name)))
            ->first();

        if ($fuzzy && $this->nameSimilarity($normalizedName, $this->normalizeName($fuzzy->name)) >= 0.75) {
            return $fuzzy;
        }

        return DrugMasterProduct::create([
            'name' => $name,
            'scientific_name' => $name,
            'barcode' => $barcode ?: null,
            'category' => null,
            'unit' => null,
            'reference_price' => null,
            'traits' => ['name_normalized' => $normalizedName],
            'created_by_user_id' => $userId,
        ]);
    }

    private function normalizeName(string $name): string
    {
        $value = mb_strtolower(trim($name));
        $value = $this->removeAccents($value);
        return preg_replace('/[^a-z0-9\p{L}\p{N}]+/u', ' ', $value);
    }

    private function removeAccents(string $value): string
    {
        if (!function_exists('transliterator_transliterate')) {
            return $value;
        }

        $translated = @transliterator_transliterate('Any-Latin; Latin-ASCII; Lower()', $value);
        return $translated !== false && $translated !== '' ? $translated : $value;
    }

    private function nameSimilarity(string $a, string $b): float
    {
        $a = trim($a);
        $b = trim($b);

        if ($a === '' || $b === '') {
            return 0.0;
        }

        if ($a === $b) {
            return 1.0;
        }

        $distance = levenshtein($a, $b);
        $max = max(mb_strlen($a), mb_strlen($b));

        return $max > 0 ? 1 - ($distance / $max) : 0.0;
    }
}
