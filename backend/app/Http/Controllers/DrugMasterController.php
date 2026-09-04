<?php

namespace App\Http\Controllers;

use App\Models\DrugMasterProduct;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class DrugMasterController extends Controller
{
    /**
     * Search + autocomplete endpoint. Uses server-side pagination and LIKE
     * queries on indexed columns (name, barcode, scientific_name).
     */
    public function index(Request $request)
    {
        $query = DrugMasterProduct::query()->withCount('products');

        if ($request->filled('search')) {
            $search = trim($request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('scientific_name', 'like', "%{$search}%")
                    ->orWhere('barcode', 'like', "%{$search}%")
                    ->orWhere('manufacturer', 'like', "%{$search}%")
                    ->orWhere('category', 'like', "%{$search}%");
            });
        }

        if ($request->filled('category')) {
            $query->where('category', $request->input('category'));
        }

        if ($request->boolean('only_active') && $request->boolean('only_active') === true) {
            $query->where('is_active', true);
        }

        return response()->json(
            $query->orderBy('name')->paginate($request->integer('per_page', 20))
        );
    }

    public function show($id)
    {
        $master = DrugMasterProduct::withCount('products')->findOrFail($id);
        return response()->json($master);
    }

    /**
     * Create a new master product, de-duplicating against existing records by
     * barcode (exact) then normalized name match so the same drug is never
     * created twice in the master database.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'scientific_name' => 'nullable|string|max:255',
            'barcode' => 'nullable|string|max:255',
            'strength' => 'nullable|string|max:255',
            'dosage_form' => 'nullable|string|max:255',
            'manufacturer' => 'nullable|string|max:255',
            'category' => 'nullable|string|max:255',
            'route' => 'nullable|string|max:255',
            'unit' => 'nullable|string|max:255',
            'reference_price' => 'nullable|numeric|min:0',
        ]);

        $barcode = $request->filled('barcode') ? trim((string) $request->input('barcode')) : null;

        if ($barcode) {
            $existing = DrugMasterProduct::where('barcode', $barcode)->first();
            if ($existing) {
                return response()->json(['message' => 'يوجد منتج أساسي بنفس الباركود بالفعل.', 'master' => $existing], 409);
            }
        }

        $normalizedName = $this->normalizeName($validated['name']);
        if ($existing = $this->findByNormalizedName($normalizedName)) {
            return response()->json(['message' => 'يوجد منتج أساسي مشابه بالاسم.', 'master' => $existing], 409);
        }

        $validated['created_by_user_id'] = $request->user()->id;
        $validated['traits'] = ['name_normalized' => $normalizedName];

        $master = DrugMasterProduct::create($validated);

        return response()->json($master, 201);
    }

    public function update(Request $request, $id)
    {
        $master = DrugMasterProduct::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'scientific_name' => 'nullable|string|max:255',
            'barcode' => 'nullable|string|max:255',
            'strength' => 'nullable|string|max:255',
            'dosage_form' => 'nullable|string|max:255',
            'manufacturer' => 'nullable|string|max:255',
            'category' => 'nullable|string|max:255',
            'route' => 'nullable|string|max:255',
            'unit' => 'nullable|string|max:255',
            'reference_price' => 'nullable|numeric|min:0',
        ]);

        if (isset($validated['name'])) {
            $validated['traits'] = array_merge((array) $master->traits, [
                'name_normalized' => $this->normalizeName($validated['name']),
            ]);
        }

        $master->update($validated);

        return response()->json($master);
    }

    /**
     * Disable (soft-disable) or re-enable a master product.
     */
    public function setActive(Request $request, $id)
    {
        $master = DrugMasterProduct::findOrFail($id);

        $validated = $request->validate([
            'is_active' => 'required|boolean',
        ]);

        $master->update(['is_active' => $validated['is_active']]);

        return response()->json($master);
    }

    public function destroy($id)
    {
        $master = DrugMasterProduct::findOrFail($id);
        // Detach tenant products so they are not cascade-deleted.
        Product::where('master_product_id', $master->id)->update(['master_product_id' => null]);
        $master->delete();

        return response()->json(['message' => 'تم حذف المنتج الأساسي.']);
    }

    /**
     * Link one or many tenant products to a master record.
     */
    public function link(Request $request, int $masterId)
    {
        $validated = $request->validate([
            'product_ids' => 'required|array',
            'product_ids.*' => 'integer',
        ]);

        $master = DrugMasterProduct::findOrFail($masterId);

        Product::whereIn('id', $validated['product_ids'])
            ->where('user_id', $request->user()->id)
            ->update(['master_product_id' => $master->id]);

        return response()->json(['message' => 'تم ربط المنتجات بالمنتج الأساسي.']);
    }

    /**
     * Duplicate-detection: return candidate masters whose normalized name is
     * similar to the given query so an admin can review/merge instead of
     * creating duplicates.
     */
    public function detectDuplicates(Request $request)
    {
        $request->validate(['name' => 'required|string|max:255']);

        $normalized = $this->normalizeName($request->input('name'));

        $candidates = DrugMasterProduct::all()
            ->filter(fn ($m) => $this->nameSimilarity($normalized, $m->traits['name_normalized'] ?? $this->normalizeName($m->name)) >= 0.6)
            ->sortByDesc(fn ($m) => $this->nameSimilarity($normalized, $m->traits['name_normalized'] ?? $this->normalizeName($m->name)))
            ->values()
            ->take(10);

        $exact = DrugMasterProduct::where('name', $request->input('name'))->first();

        return response()->json([
            'exact_match' => $exact,
            'candidates' => $candidates,
        ]);
    }

    /**
     * Fast focused search used for autocomplete suggestions.
     */
    public function search(Request $request)
    {
        $q = trim((string) $request->input('q', ''));

        $limit = min($request->integer('limit', 15), 50);

        $query = DrugMasterProduct::active();

        if ($q !== '') {
            $query->where(function ($qb) use ($q) {
                $qb->where('name', 'like', "%{$q}%")
                    ->orWhere('scientific_name', 'like', "%{$q}%")
                    ->orWhere('barcode', 'like', "%{$q}%")
                    ->orWhere('manufacturer', 'like', "%{$q}%");
            });
        }

        return response()->json(
            $query->orderBy('name')->limit($limit)->get()
        );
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

    private function findByNormalizedName(string $normalized)
    {
        if ($normalized === '') {
            return null;
        }

        foreach (DrugMasterProduct::all() as $master) {
            $norm = $master->traits['name_normalized'] ?? $this->normalizeName($master->name);
            if ($this->nameSimilarity($normalized, $norm) >= 0.92) {
                return $master;
            }
        }

        return null;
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
