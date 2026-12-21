<?php

namespace App\Http\Controllers;

use App\Models\InventoryBatch;
use App\Models\PharmacyInventory;
use App\Models\Product;
use App\Models\Warehouse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AiController extends Controller
{
    public function chat(Request $request)
    {
        $request->validate([
            'message' => 'required|string|max:4000',
        ]);

        $message = trim((string) $request->input('message'));
        $apiKey = trim((string) config('services.gemini.key', ''));

        if ($this->hasUsableGeminiKey($apiKey)) {
            try {
                $answer = $this->askGemini($apiKey, $message);
                if ($answer !== '') {
                    return response()->json([
                        'success' => true,
                        'response' => $answer,
                        'source' => 'gemini',
                    ]);
                }
            } catch (\Throwable $e) {
                Log::warning('Gemini AI failed, trying OpenAI then local fallback', ['error' => $e->getMessage()]);
            }
        }

        // Try OpenAI if configured
        $openaiKey = trim((string) config('services.openai.key', ''));
        if ($openaiKey) {
            try {
                $openaiAnswer = $this->askOpenAI($openaiKey, $message);
                if ($openaiAnswer !== '') {
                    return response()->json([
                        'success' => true,
                        'response' => $openaiAnswer,
                        'source' => 'openai',
                    ]);
                }
            } catch (\Throwable $e) {
                Log::warning('OpenAI call failed, using local fallback', ['error' => $e->getMessage()]);
            }
        }

        return response()->json([
            'success' => true,
            'response' => $this->localAssistantResponse($message),
            'source' => ($this->hasUsableGeminiKey($apiKey) || $openaiKey) ? 'local_fallback' : 'local_free',
        ]);
    }

    private function hasUsableGeminiKey(string $apiKey): bool
    {
        $lower = strtolower($apiKey);

        return $apiKey !== ''
            && !str_contains($lower, 'your_')
            && !str_contains($lower, 'gemini_api_key')
            && !str_contains($lower, 'put_');
    }

    private function askGemini(string $apiKey, string $message): string
    {
        $inventory = $this->getInventoryContext();

        $roleLabel = $this->currentRoleLabel();
        $systemText = "You are a pharmacy assistant for Iraq integrated with this " . $roleLabel . "'s inventory system. Answer in Arabic, be concise, and never present the answer as a final medical diagnosis. Emergency or unclear cases need a physician." . "\n\n";

        if (!empty($inventory)) {
            $systemText .= "Here is the " . $roleLabel . "'s current inventory data:\n" . implode("\n", $inventory) . "\n\nUse this data to answer stock, price, expiry, and reorder questions. If the user asks about stock, list what's available or what needs reordering.";

            $limitedMessage = mb_substr($message, 0, 1000);
        } else {
            $systemText .= 'The inventory is currently empty. Advise the user to add products.';
            $limitedMessage = mb_substr($message, 0, 1000);
        }

        $model = config('services.gemini.model', 'gemini-flash-latest');

        $payload = [
            'systemInstruction' => [
                'parts' => [[
                    'text' => $systemText,
                ]],
            ],
            'contents' => [[
                'role' => 'user',
                'parts' => [['text' => $limitedMessage]],
            ]],
            'generationConfig' => [
                'temperature' => 0.6,
                'maxOutputTokens' => 2048,
                'topP' => 0.9,
            ],
        ];

        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent";

        // Gemini can return transient 429/503 "high demand" responses; retry a
        // few times with short backoff before giving up to the local fallback.
        // Also lift the PHP execution time limit for this request, since the
        // external AI call can legitimately take longer than the default 60s.
        set_time_limit(120);
        $response = null;
        for ($attempt = 1; $attempt <= 2; $attempt++) {
            $response = $this->postJsonViaCurl($url, $payload, 30, '', $attempt > 1 ? 3 : 0, ['x-goog-api-key: ' . $apiKey]);

            $transient = $response === null;
            if (!$transient) {
                $tStatus = (int) $response['status'];
                $transient = in_array($tStatus, [429, 500, 502, 503, 504], true);
            }

            if (!$transient) {
                break;
            }
        }

        if ($response === null || $response['status'] < 200 || $response['status'] >= 300) {
            Log::warning('Gemini API error', [
                'status' => $response['status'] ?? 'n/a',
                'body' => substr((string) ($response['body'] ?? ''), 0, 500),
            ]);

            return '';
        }

        $json = json_decode((string) $response['body'], true);
        return trim((string) data_get($json, 'candidates.0.content.parts.0.text', ''));
    }

    /**
     * POST JSON via native cURL. This avoids Guzzle's DNS resolution failures
     * observed when running under `php artisan serve` on some environments.
     */
    private function postJsonViaCurl(string $url, array $payload, int $timeoutSeconds = 45, string $bearer = '', int $delaySeconds = 0, array $extraHeaders = []): ?array
    {
        if ($delaySeconds > 0) {
            usleep($delaySeconds * 1000000);
        }

        $ch = curl_init($url);
        $headers = array_merge(['Content-Type: application/json'], $extraHeaders);
        if ($bearer !== '') {
            $headers[] = 'Authorization: Bearer ' . $bearer;
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => $timeoutSeconds,
            CURLOPT_CONNECTTIMEOUT => 20,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($payload),
        ]);

        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $errno = curl_errno($ch);
        $error = curl_error($ch);

        if ($errno !== CURLE_OK) {
            Log::warning('AI cURL transport error', ['errno' => $errno, 'error' => $error]);
            return null;
        }

        curl_close($ch);

        return ['status' => $status, 'body' => $body];
    }

    private function getInventoryContext(): array
    {
        $lines = [];

        $inventory = $this->userInventory();

        if ($inventory->isEmpty()) {
            return [];
        }

        $lowStock = $inventory->filter(fn ($i) => $i->quantity <= ($i->minimum_stock_threshold ?: 10));
        $inStock = $inventory->filter(fn ($i) => $i->quantity > ($i->minimum_stock_threshold ?: 10));

        $lines[] = "Total products in stock: {$inventory->count()}";

        if ($lowStock->isNotEmpty()) {
            $lines[] = 'LOW STOCK / NEEDS REORDER:';
            foreach ($lowStock as $i) {
                $alert = $i->minimum_stock_threshold ?: 10;
                $lines[] = "- {$i->name}" . ($i->scientific_name ? " ({$i->scientific_name})" : '') . " | qty: {$i->quantity} (alert at {$alert})";
            }
        }

        if ($inStock->isNotEmpty()) {
            $lines[] = 'AVAILABLE STOCK:';
            foreach ($inStock as $i) {
                $expiry = $i->expiry_date ?: 'N/A';
                $lines[] = "- {$i->name}" . ($i->scientific_name ? " ({$i->scientific_name})" : '') . " | price: {$i->price} | qty: {$i->quantity} | expiry: {$expiry}";
            }
        }

        return $lines;
    }

    /**
     * Return the caller's stock aggregated per product, regardless of account
     * type. Pharmacies store stock in pharmacy_inventories; stores and drug
     * stores keep it in inventory_batches across their warehouses (owned
     * products). Row shape: name, scientific_name, price, quantity,
     * expiry_date (nearest), minimum_stock_threshold.
     */
    private function userInventory()
    {
        $userId = Auth::id();
        $role = strtolower((string) optional(Auth::user())->role);

        if ($this->isStoreRole($role)) {
            return $this->storeInventory($userId);
        }

        return $this->pharmacyInventory($userId);
    }

    private function isStoreRole(string $role): bool
    {
        return in_array($role, ['drug_store', 'drugstore', 'store', 'warehouse', 'مذخر'], true);
    }

    private function pharmacyInventory(int $userId)
    {
        return PharmacyInventory::query()
            ->where('pharmacy_id', $userId)
            ->join('products', 'pharmacy_inventories.product_id', '=', 'products.id')
            ->orderBy('pharmacy_inventories.stock_quantity')
            ->limit(100)
            ->get([
                'products.name',
                'products.scientific_name',
                'pharmacy_inventories.stock_quantity as quantity',
                'pharmacy_inventories.retail_price as price',
                'pharmacy_inventories.expiry_date',
                'pharmacy_inventories.minimum_stock_threshold',
            ]);
    }

    private function storeInventory(int $userId)
    {
        return InventoryBatch::query()
            ->join('products', 'products.id', '=', 'inventory_batches.product_id')
            ->where('products.user_id', $userId)
            ->select([
                'products.name',
                'products.scientific_name',
                'products.price',
                'products.min_stock_threshold',
                DB::raw('SUM(inventory_batches.quantity) as quantity'),
                DB::raw('MIN(inventory_batches.expiry_date) as expiry_date'),
            ])
            ->groupBy('products.id', 'products.name', 'products.scientific_name', 'products.price', 'products.min_stock_threshold')
            ->havingRaw('SUM(inventory_batches.quantity) > 0')
            ->orderBy('quantity')
            ->limit(100)
            ->get();
    }

    private function currentRoleLabel(): string
    {
        $role = strtolower((string) optional(Auth::user())->role);

        return $this->isStoreRole($role) ? 'store (drug store / warehouse)' : 'pharmacy';
    }

    private function localAssistantResponse(string $message): string
    {
        $products = $this->findRelatedProducts($message);
        $intent = $this->detectIntent($message);

        if ($this->isStockQuestion($message) && $products->isEmpty()) {
            return $this->localStockAnswer($this->userInventory());
        }

        if ($products->isNotEmpty()) {
            $lines = ["🔍 نتائج البحث في المخزون:", ''];
            foreach ($products as $product) {
                $scientificName = $product->scientific_name ? " ({$product->scientific_name})" : '';
                $expiry = $product->expiry_date ?: 'غير محدد';
                $lines[] = "• {$product->name}{$scientificName}";
                $lines[] = "  السعر: {$product->price} | الكمية: {$product->quantity} | الصلاحية: {$expiry}";
                $lines[] = '';
            }
        } else {
            $lines = ['⚠️ لم يتم العثور على نتائج مطابقة في المخزون.'];
            $lines[] = 'جرّب البحث بالاسم التجاري، المادة الفعالة، أو الباركود.';
            $lines[] = '';
        }

        $tips = match ($intent) {
            'alternative' => '💡 للبحث عن بدائل: قارن المادة الفعالة والقوة وشكل الجرعة وطريقة الاستخدام. لا تعتمد على الاسم التجاري فقط.',
            'interaction' => '💡 للتحقق من التداخلات: انتبه للblood thinners، أدوية السكري، ضغط الدم، القلب، المضادات الحيوية، الحمل والرضاعة.',
            'dose' => '💡 للجرعات: يعتمد على العمر والوزن ووظائف الكلى والكبد وشدة الحالة. تأكد من النشرة أو استشر الصيدلاني المرخص.',
            'price' => $products->isNotEmpty() ? '💡 الأسعار أعلاه من بيانات المخزون الحالية.' : '💡 أرسل اسم المنتج أو الباركود للتحقق من السعر.',
            'expiry' => $products->isNotEmpty() ? '💡 استخدم الأقرب صلاحية أولاً وتحقق من المنتجات منتهية الصلاحية قبل التوزيع.' : '💡 أرسل اسم المنتج أو الباركود للتحقق من تاريخ الصلاحية.',
            default => '💡 يمكنني مساعدتك في: البحث في المخزون، البدائل الدوائية، التداخلات، الجرعات، الأسعار، وتواريخ الصلاحية.',
        };

        $lines[] = $tips;
        $lines[] = '';
        $lines[] = '⚕️ ملاحظة: هذا مساعد مجاني محلي، وليس تشخيصاً طبياً. للاستشارات الطبية استشر طبيبك.';

        return implode("\n", $lines);
    }

    private function findRelatedProducts(string $message)
    {
$words = collect(preg_split('/\s+/u', $message))
            ->map(fn ($word) => trim($word))
            ->map(fn ($word) => (string) preg_replace('/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/u', '', $word))
            ->filter(fn ($word) => mb_strlen($word) >= 3)
            ->unique()
            ->values();

        if ($words->isEmpty()) {
            return collect();
        }

        $role = strtolower((string) optional(Auth::user())->role);
        $userId = Auth::id();

        $query = $this->isStoreRole($role)
            ? InventoryBatch::query()
                ->join('products', 'products.id', '=', 'inventory_batches.product_id')
                ->where('products.user_id', $userId)
                ->select([
                    'products.name',
                    'products.scientific_name',
                    'products.price',
                    DB::raw('SUM(inventory_batches.quantity) as quantity'),
                    DB::raw('MIN(inventory_batches.expiry_date) as expiry_date'),
                ])
                ->groupBy('products.id', 'products.name', 'products.scientific_name', 'products.price')
                ->havingRaw('SUM(inventory_batches.quantity) > 0')
            : PharmacyInventory::query()
                ->where('pharmacy_inventories.pharmacy_id', $userId)
                ->where('pharmacy_inventories.stock_quantity', '>', 0)
                ->join('products', 'pharmacy_inventories.product_id', '=', 'products.id')
                ->select([
                    'products.name',
                    'products.scientific_name',
                    'pharmacy_inventories.retail_price as price',
                    'pharmacy_inventories.stock_quantity as quantity',
                    'pharmacy_inventories.expiry_date',
                ]);

        $query->where(function ($q) use ($words) {
            foreach ($words as $word) {
                $escaped = str_replace(['%', '_'], ['\\%', '\\_'], $word);
                $q->orWhere('products.name', 'like', "%{$escaped}%")
                    ->orWhere('products.scientific_name', 'like', "%{$escaped}%")
                    ->orWhere('products.barcode', 'like', "%{$escaped}%");
            }
        });

        return $query->orderBy('products.name')->limit(5)->get();
    }

    private function detectIntent(string $message): string
    {
        $lower = mb_strtolower($message);

        if ($this->containsAny($lower, ['alternative', 'substitute', "\u{0628}\u{062F}\u{064A}\u{0644}", "\u{0628}\u{062F}\u{0627}\u{0626}\u{0644}"])) {
            return 'alternative';
        }

        if ($this->containsAny($lower, ['interaction', 'interact', "\u{062A}\u{062F}\u{0627}\u{062E}\u{0644}", "\u{064A}\u{062A}\u{0639}\u{0627}\u{0631}\u{0636}"])) {
            return 'interaction';
        }

        if ($this->containsAny($lower, ['dose', 'dosage', "\u{062C}\u{0631}\u{0639}\u{0629}", "\u{0643}\u{0645} \u{0645}\u{0631}\u{0629}"])) {
            return 'dose';
        }

        if ($this->containsAny($lower, ['price', "\u{0633}\u{0639}\u{0631}"])) {
            return 'price';
        }

        if ($this->containsAny($lower, ['expiry', 'expire', "\u{0627}\u{0646}\u{062A}\u{0647}\u{0627}\u{0621}", "\u{0645}\u{0646}\u{062A}\u{0647}\u{064A}"])) {
            return 'expiry';
        }

        return 'general';
    }

    private function containsAny(string $text, array $needles): bool
    {
        foreach ($needles as $needle) {
            if (str_contains($text, $needle)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Detect a generic "what stock do I have" question (no specific product),
     * so the free local assistant can list the available inventory.
     */
    private function isStockQuestion(string $message): bool
    {
        $lower = mb_strtolower($message);

        return $this->containsAny($lower, [
            'stock', 'inventory', 'available', 'medicines', 'what do we have', 'what medicines',
            // Arabic: what medicines do we have / stock / quantity / inventory
            "عندنا علاجات", "عدنا علاجات", "عندي علاجات", "عندي ادوية", "عندنا ادوية",
            "شكد مخزون", "شو المخزون", "المخزون", "الادوية الموجودة", "الادوية المتوفرة",
            "مخزوني", "قائمة الادوية", "العلاجات الموجودة",
            "ما عندنا من علاجات", "منو موجود",
        ]);
    }

    private function localStockAnswer($inventory): string
    {
        $lines = [];

        if ($inventory->isEmpty()) {
            $lines[] = '⚠️ المخزون فارغ حاليًا، لا توجد منتجات متاحة.';
            $lines[] = 'أضف منتجات إلى مخزونك أولاً.';
        } else {
            $lines[] = '📋 المخزون المتوفر حاليًا:';
            $lines[] = '';
            foreach ($inventory as $item) {
                $scientific = $item->scientific_name ? " ({$item->scientific_name})" : '';
                $expiry = $item->expiry_date ?: 'غير محدد';
                $lines[] = "• {$item->name}{$scientific}";
                $lines[] = "  السعر: {$item->price} | الكمية: {$item->quantity} | الصلاحية: {$expiry}";
                $lines[] = '';
            }

            $totalQty = (int) collect($inventory)->sum('quantity');
            $lines[] = "إجمالي: {$inventory->count()} منتج، بكمية كلية {$totalQty}.";
        }

        $lines[] = '';
        $lines[] = '⚕️ ملاحظة: هذا مساعد مجاني محلي، وليس تشخيصاً طبياً. للاستشارات الطبية استشر طبيبك.';

        return implode("\n", $lines);
    }

    private function askOpenAI(string $apiKey, string $message): string
    {
        $payload = [
            'model' => 'gpt-4o-mini',
            'messages' => [
                ['role' => 'system', 'content' => 'You are a pharmacy assistant for Iraq. Answer in Arabic, be concise, and never present the answer as a final medical diagnosis. Emergency or unclear cases need a physician.'],
                ['role' => 'user', 'content' => $message],
            ],
            'max_tokens' => 800,
            'temperature' => 0.6,
        ];

        $url = 'https://api.openai.com/v1/chat/completions';

        $response = $this->postJsonViaCurl($url, $payload, 45, $apiKey);

        if ($response === null || $response['status'] < 200 || $response['status'] >= 300) {
            Log::warning('OpenAI API error', ['status' => $response['status'] ?? 'n/a', 'body' => $response['body'] ?? '']);
            return '';
        }

        $json = json_decode((string) $response['body'], true);
        return trim((string) data_get($json, 'choices.0.message.content', ''));
    }
}
