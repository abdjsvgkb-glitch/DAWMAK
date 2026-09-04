<?php

namespace App\Services;

use App\Models\BonusOffer;
use App\Models\BonusRedemption;
use App\Models\InventoryBatch;
use App\Models\PharmacyInventory;
use App\Models\Product;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * Centralises bonus ("buy X get Y") logic so that order creation, the
 * pharmacy POS and the supplier/return workflows all share one consistent,
 * locking-safe implementation.  Prevent negative stock and duplicate
 * reservations, and keep an audit trail in bonus_redemptions.
 */
class BonusService
{
    /**
     * Resolve the active bonus rule for a product and the stock owner.
     *
     * Returns an array with: name, buy, get, source ('offer'|'product'|null).
     * Order of precedence: an active dedicated BonusOffer wins, otherwise the
     * legacy per-product bonus_threshold/bonus_quantity fields are used.
     */
    public function resolveRule(Product $product, ?int $ownerUserId = null): ?array
    {
        $ownerId = $ownerUserId ?? $product->user_id;

        $offer = BonusOffer::where('user_id', $ownerId)
            ->where('product_id', $product->id)
            ->active()
            ->orderBy('id', 'desc')
            ->first();

        if ($offer) {
            return [
                'name' => $offer->name,
                'buy' => (int) $offer->buy_quantity,
                'get' => (int) $offer->get_quantity,
                'source' => 'offer',
                'offer_id' => $offer->id,
            ];
        }

        $buy = (int) ($product->bonus_threshold ?? 0);
        $get = (int) ($product->bonus_quantity ?? 0);

        if ($buy > 0 && $get > 0) {
            return [
                'name' => null,
                'buy' => $buy,
                'get' => $get,
                'source' => 'product',
                'offer_id' => null,
            ];
        }

        return null;
    }

    /**
     * Compute the number of bonus units earned for a given purchased quantity.
     */
    public function computeBonusCount(int $purchasedQty, array $rule): int
    {
        if ($purchasedQty <= 0 || empty($rule) || $rule['buy'] <= 0) {
            return 0;
        }
        return (int) floor($purchasedQty / $rule['buy']) * $rule['get'];
    }

    /**
     * Reserve bonus stock from a set of FEFO-ordered stock batches with row
     * locking, guarding against negative stock.
     *
     * @param  \Illuminate\Support\Collection|array  $batches  batches already locked (lockForUpdate)
     * @param  int                                   $bonusCount
     * @return bool true if the full bonus quantity could be reserved
     */
    public function reserveFromBatches($batches, int $bonusCount): bool
    {
        if ($bonusCount <= 0) {
            return true;
        }

        $available = collect($batches)->sum('quantity');
        if ($available < $bonusCount) {
            return false;
        }

        $remaining = $bonusCount;
        foreach ($batches as $batch) {
            if ($remaining <= 0) {
                break;
            }
            $deduct = min($remaining, (int) $batch->quantity);
            $batch->decrement('quantity', $deduct);
            $batch->refresh();
            $remaining -= $deduct;
        }

        return $remaining <= 0;
    }

    /**
     * Reserve bonus stock for a drug_store/supplier order from inventory_batches.
     *
     * @return array ['ok' => bool, 'rule' => ?array, 'bonus_count' => int]
     */
    public function reserveOrderBonus(Product $product, int $purchasedQty, ?int $ownerUserId = null, ?int $warehouseId = null): array
    {
        $rule = $this->resolveRule($product, $ownerUserId);
        if (!$rule) {
            return ['ok' => true, 'rule' => null, 'bonus_count' => 0];
        }

        $bonusCount = $this->computeBonusCount($purchasedQty, $rule);
        if ($bonusCount <= 0) {
            return ['ok' => true, 'rule' => $rule, 'bonus_count' => 0];
        }

        $batchQuery = InventoryBatch::where('product_id', $product->id)->where('quantity', '>', 0);
        if ($warehouseId) {
            $batchQuery->where('warehouse_id', $warehouseId);
        }
        $batches = $batchQuery->orderBy('expiry_date', 'asc')->lockForUpdate()->get();

        $ok = $this->reserveFromBatches($batches, $bonusCount);

        return ['ok' => $ok, 'rule' => $rule, 'bonus_count' => $ok ? $bonusCount : 0];
    }

    /**
     * Reserve bonus stock for a pharmacy's own retail POS from pharmacy_inventories.
     *
     * @return array ['ok' => bool, 'order_items' => array(bonus lines), 'bonus_count' => int]
     */
    public function reservePharmacyPosBonus(Product $product, int $purchasedQty, array $pharmacyBatchIds, ?int $ownerUserId = null): array
    {
        $rule = $this->resolveRule($product, $ownerUserId);
        if (!$rule) {
            return ['ok' => true, 'items' => [], 'bonus_count' => 0];
        }

        $bonusCount = $this->computeBonusCount($purchasedQty, $rule);
        if ($bonusCount <= 0) {
            return ['ok' => true, 'items' => [], 'bonus_count' => 0];
        }

        // Pharmacy bonus stock is drawn from pharmacy_inventory batches that
        // belong to the same pharmacy (FEFO by expiry). Only the batches being
        // sold for that product may contribute, but bonus units are free so they
        // may come from any batch of the same product with stock.
        $batches = PharmacyInventory::where('pharmacy_id', Auth::id())
            ->where('product_id', $product->id)
            ->where('stock_quantity', '>', 0)
            ->orderBy('expiry_date', 'asc')
            ->lockForUpdate()
            ->get();

        $available = $batches->sum('stock_quantity');
        if ($available < $bonusCount) {
            return ['ok' => false, 'items' => [], 'bonus_count' => 0];
        }

        $remaining = $bonusCount;
        $lines = [];
        foreach ($batches as $batch) {
            if ($remaining <= 0) {
                break;
            }
            $deduct = min($remaining, (int) $batch->stock_quantity);
            $batch->decrement('stock_quantity', $deduct);
            $remaining -= $deduct;
            $lines[] = [
                'inventory_id' => $batch->id,
                'product_id' => $product->id,
                'quantity' => $deduct,
                'price' => 0,
            ];
        }

        return ['ok' => $remaining <= 0, 'items' => $remaining <= 0 ? $lines : [], 'bonus_count' => $remaining <= 0 ? $bonusCount : 0];
    }

    /**
     * Record a bonus redemption (audit / history) entry.
     */
    public function record(array $data): BonusRedemption
    {
        return BonusRedemption::create([
            'user_id' => $data['user_id'] ?? (Auth::check() ? Auth::id() : null),
            'order_id' => $data['order_id'] ?? null,
            'order_item_id' => $data['order_item_id'] ?? null,
            'product_id' => $data['product_id'],
            'bonus_offer_id' => $data['bonus_offer_id'] ?? null,
            'purchased_quantity' => $data['purchased_quantity'] ?? 0,
            'bonus_quantity' => $data['bonus_quantity'] ?? 0,
            'status' => $data['status'] ?? 'reserved',
            'source' => $data['source'] ?? 'order',
            'note' => $data['note'] ?? null,
            'created_by' => $data['created_by'] ?? (Auth::check() ? Auth::id() : null),
        ]);
    }

    /**
     * Mark all reserved bonus redemptions for an order as released.
     *
     * IMPORTANT: This only updates the audit trail. The controllers that handle
     * order return / rejection ALREADY restore the bonus stock (bonus items were
     * deducted from inventory at order creation, so they must be restored by the
     * same restore-all-items logic). Reintroducing stock restoration here would
     * double the quantity, so we deliberately keep this audit-only.
     */
    public function releaseForOrder(int $orderId): int
    {
        return BonusRedemption::where('order_id', $orderId)
            ->where('status', 'reserved')
            ->update(['status' => 'released']);
    }

    /**
     * Restore a quantity of a product back into an inventory_batches row
     * (reusing the latest-expiring batch, else creating a restore batch).
     */
    public function restoreToInventoryBatch(Product $product, int $quantity): void
    {
        if ($quantity <= 0) {
            return;
        }

        $batch = InventoryBatch::where('product_id', $product->id)
            ->orderBy('expiry_date', 'desc')
            ->first();

        if ($batch) {
            $batch->increment('quantity', $quantity);
        } else {
            InventoryBatch::create([
                'product_id' => $product->id,
                'batch_number' => 'RESTORE-' . $product->id . '-' . time(),
                'barcode' => $product->barcode ?? 'RESTORE-' . $product->id,
                'quantity' => $quantity,
                'expiry_date' => $product->expiry_date ?? now()->addYear()->toDateString(),
            ]);
        }

        $product->update(['quantity' => (int) InventoryBatch::where('product_id', $product->id)->sum('quantity')]);
    }

    /**
     * Synchronise a product's denormalised quantity with its batch sums.
     */
    public function syncProductQuantity(Product $product): void
    {
        $total = (int) InventoryBatch::where('product_id', $product->id)->sum('quantity');
        $product->update(['quantity' => $total]);
    }
}
