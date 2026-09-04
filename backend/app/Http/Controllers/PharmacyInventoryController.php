<?php

namespace App\Http\Controllers;

use App\Models\PharmacyInventory;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class PharmacyInventoryController extends Controller
{
    public function index(Request $request)
    {
        $user = Auth::user();

        $query = PharmacyInventory::with('product')
            ->where('pharmacy_id', $user->id);

        if ($request->filled('search')) {
            $search = $request->search;
            $query->whereHas('product', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('scientific_name', 'like', "%{$search}%")
                  ->orWhere('barcode', 'like', "%{$search}%");
            });
        }

        if ($request->filled('expiring')) {
            $query->where('expiry_date', '<=', now()->addMonths((int)$request->expiring));
        }

        if ($request->boolean('low_stock')) {
            $query->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold');
        }

        $inventory = $query->orderBy('expiry_date', 'asc')->paginate($request->per_page ?? 50);

        return response()->json($inventory);
    }

    public function show($id)
    {
        $item = PharmacyInventory::with('product', 'order')
            ->where('pharmacy_id', Auth::id())
            ->findOrFail($id);
        return response()->json($item);
    }

    public function update(Request $request, $id)
    {
        $item = PharmacyInventory::where('pharmacy_id', Auth::id())->findOrFail($id);

        $validated = $request->validate([
            'retail_price' => 'nullable|numeric|min:0',
            'cost_price' => 'nullable|numeric|min:0',
            'stock_quantity' => 'nullable|integer|min:0',
            'batch_number' => 'nullable|string|max:255',
            'expiry_date' => 'nullable|date',
            'minimum_stock_threshold' => 'nullable|integer|min:0',
            'discount_percent' => 'nullable|numeric|min:0|max:100',
            'barcode' => 'nullable|string|max:100',
        ]);

        // Update barcode on the related product if provided
        if ($request->has('barcode') && $item->product) {
            $item->product->update(['barcode' => $request->barcode]);
        }

        $item->update($validated);
        return response()->json($item->load('product'));
    }

    public function batches($productId)
    {
        $batches = PharmacyInventory::with('product')
            ->where('pharmacy_id', Auth::id())
            ->where('product_id', $productId)
            ->where('stock_quantity', '>', 0)
            ->orderBy('expiry_date', 'asc')
            ->get();

        return response()->json($batches);
    }

    public function stats()
    {
        $userId = Auth::id();

        $totalItems = PharmacyInventory::where('pharmacy_id', $userId)->sum('stock_quantity');
        $totalProducts = PharmacyInventory::where('pharmacy_id', $userId)
            ->where('stock_quantity', '>', 0)->count('product_id');
        $lowStockCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->whereColumn('stock_quantity', '<=', 'minimum_stock_threshold')
            ->where('stock_quantity', '>', 0)
            ->count();
        $expiringCount = PharmacyInventory::where('pharmacy_id', $userId)
            ->where('expiry_date', '<=', now()->addMonths(3))
            ->where('stock_quantity', '>', 0)
            ->count();

        $totalValue = PharmacyInventory::where('pharmacy_id', $userId)
            ->select(DB::raw('SUM(stock_quantity * cost_price) as total'))->value('total') ?? 0;

        return response()->json([
            'total_items' => (int)$totalItems,
            'total_products' => (int)$totalProducts,
            'low_stock_count' => $lowStockCount,
            'expiring_count' => $expiringCount,
            'total_value' => (float)$totalValue,
        ]);
    }

    public function quickSearch(Request $request)
    {
        $user = Auth::user();
        $search = $request->q;

        $items = PharmacyInventory::with('product')
            ->where('pharmacy_id', $user->id)
            ->where('stock_quantity', '>', 0)
            ->where(function ($q) use ($search) {
                $q->whereHas('product', function ($p) use ($search) {
                    $p->where('name', 'like', "%{$search}%")
                      ->orWhere('scientific_name', 'like', "%{$search}%")
                      ->orWhere('barcode', 'like', "%{$search}%");
                });
            })
            ->orderBy('expiry_date', 'asc')
            ->limit(20)
            ->get();

        return response()->json($items);
    }

    public function searchAllProducts(Request $request)
    {
        $search = $request->q;
        if (!$search || strlen($search) < 2) {
            return response()->json([]);
        }

        $products = Product::where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('scientific_name', 'like', "%{$search}%")
                  ->orWhere('barcode', 'like', "%{$search}%");
            })
            ->orderBy('name')
            ->limit(20)
            ->get(['id', 'name', 'scientific_name', 'barcode', 'price']);

        return response()->json($products);
    }

    public function addToInventory(Request $request)
    {
        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'quantity' => 'required|integer|min:1',
            'batch_number' => 'nullable|string|max:255',
            'expiry_date' => 'nullable|date',
            'cost_price' => 'nullable|numeric|min:0',
            'retail_price' => 'nullable|numeric|min:0',
            'minimum_stock_threshold' => 'nullable|integer|min:0',
        ]);

        $userId = Auth::id();
        $product = Product::findOrFail($validated['product_id']);

        $existing = PharmacyInventory::where('pharmacy_id', $userId)
            ->where('product_id', $validated['product_id'])
            ->where('batch_number', $validated['batch_number'] ?? ('MANUAL-' . $product->id))
            ->where('expiry_date', $validated['expiry_date'] ?? $product->expiry_date)
            ->first();

        if ($existing) {
            $existing->increment('stock_quantity', $validated['quantity']);
            $item = $existing;
        } else {
            $item = PharmacyInventory::create([
                'pharmacy_id' => $userId,
                'product_id' => $validated['product_id'],
                'batch_number' => $validated['batch_number'] ?? ('MANUAL-' . $product->id . '-' . time()),
                'expiry_date' => $validated['expiry_date'] ?? $product->expiry_date,
                'stock_quantity' => $validated['quantity'],
                'cost_price' => $validated['cost_price'] ?? $product->price ?? 0,
                'retail_price' => $validated['retail_price'] ?? ($product->price * 1.2) ?? 0,
                'minimum_stock_threshold' => $validated['minimum_stock_threshold'] ?? 10,
            ]);
        }

        return response()->json($item->load('product'), 201);
    }

    public function addFromImage(Request $request)
    {
        set_time_limit(240);

        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg|max:8192',
            'default_cost_price' => 'nullable|numeric|min:0',
            'default_retail_price' => 'nullable|numeric|min:0',
        ]);

        $userId = Auth::id();
        $imagePath = $request->file('image')->store('ocr-images', 'public');
        $absolutePath = storage_path('app/public/' . $imagePath);

        $ocrService = new \App\Services\OcrExtractionService();
        $extractedText = $ocrService->extractText($imagePath);
        $terms = $ocrService->termsFromText($extractedText);

        // If OCR returned nothing, try fallback with full image search
        if (empty($terms)) {
            $extractedText = $this->fallbackOcr($absolutePath);
            $terms = $ocrService->termsFromText($extractedText);
        }

        // Match products with improved strategy
        $matchedProductIds = [];
        $matchedProducts = [];
        $barcodes = [];
        $phrases = [];
        $singleTerms = [];

        // Separate terms by type
        foreach ($terms as $term) {
            if (preg_match('/^\d{6,20}$/', $term)) {
                $barcodes[] = $term;
            } elseif (str_contains($term, ' ')) {
                $phrases[] = $term;
            } else {
                $singleTerms[] = $term;
            }
        }

        // 1. Try exact barcode matches first
        foreach ($barcodes as $barcode) {
            $product = Product::where('barcode', $barcode)->first();
            if ($product && !isset($matchedProductIds[$product->id])) {
                $matchedProductIds[$product->id] = 100;
                $matchedProducts[$product->id] = $product;
            }
        }

        // 2. Try phrase matches (multi-word)
        foreach ($phrases as $phrase) {
            $products = Product::where(function ($q) use ($phrase) {
                    $q->where('name', 'like', "%{$phrase}%")
                      ->orWhere('scientific_name', 'like', "%{$phrase}%");
                })
                ->limit(5)
                ->get();

            foreach ($products as $product) {
                if (!isset($matchedProductIds[$product->id])) {
                    $matchedProductIds[$product->id] = 80;
                    $matchedProducts[$product->id] = $product;
                }
            }
        }

        // 3. Try individual term matches with relevance scoring
        foreach ($singleTerms as $term) {
            $products = Product::where(function ($q) use ($term) {
                    $q->where('name', 'like', "%{$term}%")
                      ->orWhere('scientific_name', 'like', "%{$term}%");
                })
                ->limit(5)
                ->get();

            foreach ($products as $product) {
                $score = 60;
                // Boost score if term matches product name exactly
                if (mb_strtolower($product->name) === mb_strtolower($term)) {
                    $score = 95;
                } elseif (str_contains(mb_strtolower($product->name), mb_strtolower($term))) {
                    $score = 70;
                }
                // Boost for barcode match
                if ($product->barcode && str_contains($term, $product->barcode)) {
                    $score = 90;
                }

                if (!isset($matchedProductIds[$product->id]) || $matchedProductIds[$product->id] < $score) {
                    $matchedProductIds[$product->id] = $score;
                    $matchedProducts[$product->id] = $product;
                }
            }
        }

        // 4. Final attempt: try matching each line as-is
        if (empty($matchedProducts)) {
            $lines = preg_split('/[\r\n]+/', $extractedText);
            foreach ($lines as $line) {
                $line = trim($line);
                if (mb_strlen($line) < 3) continue;
                $products = Product::where('name', 'like', "%{$line}%")
                    ->orWhere('scientific_name', 'like', "%{$line}%")
                    ->limit(3)->get();
                foreach ($products as $p) {
                    if (!isset($matchedProductIds[$p->id])) {
                        $matchedProductIds[$p->id] = 50;
                        $matchedProducts[$p->id] = $p;
                    }
                }
            }
        }

        // 5. If still no match, auto-create products from OCR text
        $newlyCreatedNames = [];
        if (empty($matchedProducts)) {
            try {
                $result = $this->createProductsFromText($extractedText, $userId);
                foreach ($result['products'] as $p) {
                    $matchedProductIds[$p->id] = 50;
                    $matchedProducts[$p->id] = $p;
                }
                $newlyCreatedNames = $result['names'];
            } catch (\Throwable $e) {
                Log::error('createProductsFromText failed', [
                    'error' => $e->getMessage(),
                    'file' => $e->getFile() . ':' . $e->getLine(),
                ]);
            }
        }

        if (empty($matchedProducts)) {
            if (file_exists($absolutePath)) unlink($absolutePath);
            return response()->json([
                'extracted_text' => $extractedText ?: 'لم يتم استخراج نصوص',
                'terms' => $terms,
                'matched_count' => 0,
                'added' => [],
                'debug_newly_created' => $newlyCreatedNames,
                'message' => 'لم يتم التعرف على أي منتجات من الصورة. قد تحتاج إلى إضافة المنتجات يدوياً.',
            ]);
        }

        // Try to extract quantities from text
        $quantities = $this->extractQuantities($extractedText);

        // Deduplicate matched products by name (DB may hold duplicate names across users)
        $deduped = [];
        foreach ($matchedProducts as $product) {
            $key = mb_strtolower(trim($product->name));
            if (!isset($deduped[$key])) {
                $deduped[$key] = $product;
            }
        }
        $matchedProducts = $deduped;

        $added = [];
        $defaultCost = $request->float('default_cost_price', 0);
        $defaultRetail = $request->float('default_retail_price', 0);

        foreach ($matchedProducts as $product) {
            $qty = $quantities[mb_strtolower(trim($product->name))] ?? 1;

            $existing = PharmacyInventory::where('pharmacy_id', $userId)
                ->where('product_id', $product->id)
                ->where('batch_number', 'OCR-' . $product->id)
                ->whereNull('expiry_date')
                ->first();

            if ($existing) {
                $existing->increment('stock_quantity', $qty);
                $added[] = ['product' => $product->name, 'action' => 'incremented', 'quantity' => $existing->stock_quantity];
            } else {
                $item = PharmacyInventory::create([
                    'pharmacy_id' => $userId,
                    'product_id' => $product->id,
                    'batch_number' => 'OCR-' . $product->id,
                    'stock_quantity' => $qty,
                    'cost_price' => $defaultCost ?: ($product->price ?? 0),
                    'retail_price' => $defaultRetail ?: ($product->price * 1.2 ?? 0),
                    'minimum_stock_threshold' => 10,
                ]);
                $added[] = ['product' => $product->name, 'action' => 'created', 'quantity' => $qty];
            }
        }

        // Cleanup
        if (file_exists($absolutePath)) {
            unlink($absolutePath);
        }

        $msg = 'تم إضافة ' . count($added) . ' منتج إلى المخزون.';
        if (!empty($newlyCreatedNames)) {
            $msg .= ' تم إنشاء منتجات جديدة: ' . implode(', ', $newlyCreatedNames);
        }

        return response()->json([
            'extracted_text' => $extractedText,
            'matched_count' => count($matchedProducts),
            'added' => $added,
            'message' => $msg,
        ]);
    }

    /**
     * Extract quantities from OCR text. Works with both clean and scrambled
     * invoice lines, e.g. "5 × Panadol Extra 500mg", "5 Panadol Extra 500mg x",
     * "3.5 5 500mg x Panadol Extra 500mg 5" (Tesseract column scramble).
     */
    private function extractQuantities(string $text): array
    {
        $quantities = [];
        $lines = preg_split('/[\r\n]+/', $text);

        foreach ($lines as $line) {
            $line = trim($line, "| \t\r\n");
            if ($line === '') continue;

            // Remove x/× markers
            $line = preg_replace('/[xX×*]/u', ' ', $line);
            $tokens = preg_split('/\s+/u', trim($line));

            // Find the longest consecutive run of tokens that contain letters (the product name)
            $bestStart = -1;
            $bestLen = 0;
            $i = 0;
            $count = count($tokens);
            while ($i < $count) {
                if (preg_match('/\p{L}/u', $tokens[$i])) {
                    $j = $i;
                    while ($j < $count && preg_match('/\p{L}/u', $tokens[$j])) {
                        $j++;
                    }
                    if ($j - $i > $bestLen) {
                        $bestLen = $j - $i;
                        $bestStart = $i;
                    }
                    $i = $j;
                } else {
                    $i++;
                }
            }
            if ($bestStart < 0 || $bestLen === 0) continue;

            $nameTokens = array_slice($tokens, $bestStart, $bestLen);

            // Trim leading dosage/unit tokens (e.g. "500mg Panadol Extra 500mg" -> "Panadol Extra 500mg")
            $unitPattern = '/^\d{0,9}(mg|ml|g|gm|mcg|iu|mc|u|%|tablets?|capsules?|units?|قطعة|حبة|كبسول|علبة|شريط|مكغ|مل|غ|ملغ|قرص)$/u';
            while (count($nameTokens) > 1 && preg_match($unitPattern, $nameTokens[0])) {
                array_shift($nameTokens);
            }
            $name = implode(' ', $nameTokens);
            if (mb_strlen($name) < 2) continue;

            $before = array_slice($tokens, 0, $bestStart);
            $after = array_slice($tokens, $bestStart + $bestLen);

            $toInts = function (array $nums): array {
                $out = [];
                foreach ($nums as $t) {
                    if (preg_match('/^\d{1,4}$/', $t)) {
                        $v = (int) $t;
                        // Skip years (dates)
                        if ($v < 1900 || $v > 2100) {
                            $out[] = $v;
                        }
                    }
                }
                return $out;
            };

            $beforeInts = $toInts($before);
            $afterInts = $toInts($after);

            $qty = null;
            if (!empty($afterInts)) {
                $qty = end($afterInts);
            } elseif (!empty($beforeInts)) {
                $qty = end($beforeInts);
            }

            if ($qty === null || $qty <= 0 || $qty > 1000) continue;

            $product = Product::where('name', 'like', "%{$name}%")
                ->orWhere('scientific_name', 'like', "%{$name}%")
                ->first();
            if (!$product) {
                // OCR sometimes splits words ("Extra" -> "E tra", "Amoxicillin" -> "Amo icillin").
                // Fallback: compare names with all whitespace removed.
                $collapsed = mb_strtolower(preg_replace('/\s+/u', '', $name));
                if (mb_strlen($collapsed) >= 4) {
                    $bestProd = null;
                    $bestScore = 0.0;
                    foreach (Product::all(['id', 'name']) as $p) {
                        $pc = mb_strtolower(preg_replace('/\s+/u', '', $p->name));
                        if ($pc === $collapsed) { $bestProd = $p; $bestScore = 100.0; break; }
                        similar_text($collapsed, $pc, $score);
                        if ($score > $bestScore) { $bestScore = $score; $bestProd = $p; }
                    }
                    if ($bestProd && $bestScore >= 60) {
                        $product = $bestProd;
                    }
                }
            }
            if ($product) {
                $quantities[mb_strtolower(trim($product->name))] = $qty;
            }
        }

        return $quantities;
    }

    /**
     * Extract medication names from OCR text and create Product entries.
     */
    private function createProductsFromText(string $text, int $userId): array
    {
        $products = [];
        $names = [];
        $skipWords = ['capsules', 'capsule', 'tablets', 'tablet', 'mg', 'ml', 'gm', 'g', 'mcg', 'iu', 'mEq', '%',
                      'antibiotic', 'قطعة', 'حبة', 'كبسول', 'ملغ', 'مل', 'غ', 'مكغ', 'علبة', 'شريط'];

        // Normalize Unicode punctuation first
        $text = preg_replace('/[\x{2013}\x{2014}\x{2018}\x{2019}\x{201C}\x{201D}\x{2022}\x{2026}]/u', ' ', $text);

        // Split by separators
        $lines = preg_split('/[\r\n;:{}()\'"\[\]]+/', $text);
        $cleanedNames = [];

        foreach ($lines as $line) {
            $line = trim($line);

            // Remove leading numbers/dots/bullets + trailing numbers
            $line = preg_replace('/^[\d\s\.\-\•\*]+/', '', $line);
            $line = preg_replace('/\s*\d+\s*$/', '', $line);
            $line = trim($line, " .\t\n\r\0\x0B");

            if (mb_strlen($line) < 2) continue;

            // Skip if starts with a measurement unit or single letter
            $firstWord = mb_strtolower(explode(' ', $line)[0]);
            if (in_array($firstWord, $skipWords)) continue;
            if (mb_strlen($firstWord) === 1 && !preg_match('/\p{Arabic}/u', $firstWord)) continue;

            // Skip pure generic or numbers
            if (in_array(mb_strtolower($line), $skipWords)) continue;
            if (preg_match('/^\d+$/', $line)) continue;

            // Remove dosage info (e.g. "500 mg", "10ml")
            $name = trim(preg_replace('/\d+\s*(mg|ml|gm|g|mcg|iu|mEq|%)\b/i', '', $line));
            $name = preg_replace('/\d+/', '', $name); // Remove remaining standalone numbers
            $name = rtrim($name, ' .:-;,)}]/\'"');
            $name = preg_replace('/[^\p{L}\p{N}\s\-\.\/]/u', '', $name);
            $name = preg_replace('/\s+/', ' ', $name);
            $name = trim($name);

            if (mb_strlen($name) < 2) continue;
            $lower = mb_strtolower($name);
            if (in_array($lower, $skipWords)) continue;
            if (preg_match('/^\d+$/', $name)) continue;

            // Avoid duplicates
            $key = mb_strtolower(trim($name));
            if (isset($cleanedNames[$key])) continue;
            $cleanedNames[$key] = true;

            try {
                $product = Product::create([
                    'user_id' => $userId,
                    'name' => $name,
                    'scientific_name' => $name,
                    'expiry_date' => now()->addYears(3)->toDateString(),
                    'price' => 0,
                    'quantity' => 999,
                ]);
                $products[] = $product;
                $names[] = $name;
            } catch (\Throwable $e) {
                Log::warning('Failed to create product from OCR', ['name' => $name, 'error' => $e->getMessage()]);
            }
        }

        return ['products' => $products, 'names' => $names];
    }

    private function fallbackOcr(string $absolutePath): string
    {
        $text = '';

        if (PHP_OS_FAMILY !== 'Windows' || is_file('C:\\Program Files\\Tesseract-OCR\\tesseract.exe')) {
            $tesseract = 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
            $devNull = 'NUL';
            $text = trim((string) shell_exec($tesseract . ' ' . escapeshellarg($absolutePath) . ' stdout -l ara+eng --psm 4 2>' . $devNull));
            if ($text) return $text;
            $text = trim((string) shell_exec($tesseract . ' ' . escapeshellarg($absolutePath) . ' stdout -l ara+eng --psm 3 2>' . $devNull));
            if ($text) return $text;
        }

        return $text;
    }
}
