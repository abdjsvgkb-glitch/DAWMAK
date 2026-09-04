<?php

namespace App\Http\Controllers;

use App\Models\InventoryBatch;
use App\Models\Warehouse;
use Illuminate\Http\Request;

class BranchController extends Controller
{
    /**
     * List all branches (warehouses) owned by the current user, each with
     * stock totals and a main-branch flag.
     */
    public function index()
    {
        $warehouses = Warehouse::with('inventoryBatches')
            ->where('user_id', auth()->id())
            ->orderByRaw('is_main DESC, id ASC')
            ->get();

        $result = $warehouses->map(function ($wh) {
            $batches = $wh->inventoryBatches;
            return [
                'id' => $wh->id,
                'name' => $wh->name,
                'location' => $wh->location,
                'address' => $wh->address,
                'phone' => $wh->phone,
                'manager_name' => $wh->manager_name,
                'branch_type' => $wh->branch_type,
                'description' => $wh->description,
                'is_active' => $wh->is_active,
                'is_main' => $wh->is_main,
                'total_products' => $batches->unique('product_id')->count(),
                'total_quantity' => (int) $batches->sum('quantity'),
            ];
        });

        return response()->json($result);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'location' => 'nullable|string|max:255',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:50',
            'manager_name' => 'nullable|string|max:255',
            'branch_type' => 'nullable|in:main,branch,kiosk',
            'description' => 'nullable|string|max:1000',
            'is_main' => 'nullable|boolean',
        ]);

        $validated['branch_type'] = $validated['branch_type'] ?? 'branch';
        $validated['user_id'] = auth()->id();
        $validated['is_main'] = $request->boolean('is_main', false);

        // Only one main branch per user.
        if ($validated['is_main']) {
            Warehouse::where('user_id', auth()->id())->update(['is_main' => false]);
        }

        $branch = Warehouse::create($validated);

        return response()->json($branch->load('inventoryBatches'), 201);
    }

    public function update(Request $request, $id)
    {
        $branch = Warehouse::where('user_id', auth()->id())->findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'location' => 'nullable|string|max:255',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:50',
            'manager_name' => 'nullable|string|max:255',
            'branch_type' => 'nullable|in:main,branch,kiosk',
            'description' => 'nullable|string|max:1000',
            'is_main' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
        ]);

        if (array_key_exists('name', $validated)) {
            $branch->name = $validated['name'];
        }
        foreach (['location', 'address', 'phone', 'manager_name', 'branch_type', 'description'] as $field) {
            if (array_key_exists($field, $validated)) {
                $branch->{$field} = $validated[$field];
            }
        }
        if (array_key_exists('is_active', $validated)) {
            $branch->is_active = $request->boolean('is_active');
        }
        if (array_key_exists('is_main', $validated) && $request->boolean('is_main')) {
            Warehouse::where('user_id', auth()->id())
                ->where('id', '!=', $branch->id)
                ->update(['is_main' => false]);
            $branch->is_main = true;
        }

        $branch->save();

        return response()->json($branch->load('inventoryBatches'));
    }

    public function destroy($id)
    {
        $branch = Warehouse::where('user_id', auth()->id())->findOrFail($id);

        if ($branch->is_main) {
            return response()->json(['message' => 'لا يمكن حذف الفرع الرئيسي. انقل الفرع الرئيسي أولاً.'], 422);
        }

        $branch->delete();

        return response()->json(['message' => 'تم حذف الفرع.']);
    }

    /**
     * Per-branch stock view (reuses warehouse-stock grouping).
     */
    public function stock($id)
    {
        $branch = Warehouse::with('inventoryBatches')->where('id', $id)->where('user_id', auth()->id())->first();
        if (!$branch) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $grouped = $branch->inventoryBatches->groupBy('product_id')->map(function ($bs) {
            $first = $bs->first();
            return [
                'product_id' => $first->product_id,
                'product' => $first->product,
                'total_quantity' => $bs->sum('quantity'),
                'batches' => $bs->map(fn($b) => [
                    'id' => $b->id,
                    'batch_number' => $b->batch_number,
                    'quantity' => $b->quantity,
                    'expiry_date' => $b->expiry_date?->format('Y-m-d'),
                ])->values(),
            ];
        })->values();

        return response()->json([
            'branch' => [
                'id' => $branch->id,
                'name' => $branch->name,
                'is_main' => $branch->is_main,
                'branch_type' => $branch->branch_type,
                'location' => $branch->location,
            ],
            'total_products' => $grouped->count(),
            'total_quantity' => $grouped->sum('total_quantity'),
            'stock' => $grouped,
        ]);
    }

    /**
     * Set main branch and demote all others.
     */
    public function setMain(Request $request, $id)
    {
        $branch = Warehouse::where('user_id', auth()->id())->findOrFail($id);
        Warehouse::where('user_id', auth()->id())->where('id', '!=', $branch->id)->update(['is_main' => false]);
        $branch->update(['is_main' => true]);

        return response()->json(['message' => 'تم تعيين الفرع كفرع رئيسي.']);
    }

    /**
     * Summary counts for a branch dashboard card.
     */
    public function summary()
    {
        $branches = Warehouse::with('inventoryBatches')->where('user_id', auth()->id())->get();

        return response()->json([
            'total_branches' => $branches->count(),
            'active_branches' => $branches->where('is_active', true)->count(),
            'total_quantity' => $branches->sum(fn($b) => $b->inventoryBatches->sum('quantity')),
            'total_products' => $branches->flatMap(fn($b) => $b->inventoryBatches->pluck('product_id'))->unique()->count(),
        ]);
    }
}
