<?php

namespace App\Http\Controllers;

use App\Exceptions\SmartScanException;
use App\Models\SmartScan;
use App\Services\AuditLogger;
use App\Services\SmartScanService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class SmartScanController extends Controller
{
    public function __construct(protected SmartScanService $smartScanService) {}

    /** Exact barcode identification against this tenant's catalog and the shared drug reference. */
    public function identifyBarcode(string $barcode)
    {
        $result = $this->smartScanService->identifyBarcode((int) Auth::id(), $barcode);

        return response()->json([
            'success' => true,
            'found' => (bool) ($result['product'] || $result['reference']),
            ...$result,
        ]);
    }

    /**
     * POST /pharmacy/smart-scan/analyze
     * Read-only: stores the image + persists candidates for review. Nothing
     * touches inventory. Scan + items are persisted atomically.
     */
    public function analyze(Request $request)
    {
        set_time_limit(240);

        $request->validate([
            'image'     => 'required|image|mimes:jpeg,png,jpg|max:10240',
            'scan_type' => 'required|string|in:' . implode(',', SmartScan::VALID_TYPES),
        ]);

        $userId = Auth::id();
        $scanType = $request->input('scan_type');
        $imagePath = null;

        try {
            $imagePath = $this->smartScanService->storeImage($request->file('image'));

            $result = $this->smartScanService->analyze($imagePath, $scanType);
            $normalized = $this->smartScanService->normalizeItems($result['parsed'], $scanType);

            // ── Infrastructure failure (quota / network / config) ─────────
            // Do NOT persist a pointless "failed" scan — the user should
            // retry later or add items manually. Surface an honest message.
            if (!empty($result['error'])) {
                $this->smartScanService->deleteImage($imagePath);

                $message = match ($result['error']) {
                    'quota'   => 'خدمة الذكاء الاصطناعي وصلت اليوم إلى حد استخدامها — حاول لاحقاً أو أضف المنتجات يدوياً من صفحة المخزون.',
                    'config'  => 'خدمة الذكاء الاصطناعي غير معدّة مؤقتاً — حاول لاحقاً أو أضف المنتجات يدوياً من صفحة المخزون.',
                    'network' => 'تعذر الاتصال بخدمة الذكاء الاصطناعي — تحقق من الإنترنت ثم حاول لاحقاً.',
                    default   => 'خدمة الذكاء الاصطناعي غير متاحة الآن — حاول مرة أخرى بعد قليل، أو أضف المنتجات يدوياً من صفحة المخزون.',
                };

                AuditLogger::log('smart_scan.failed', null, null, 'gemini_infra_failure', [
                    'reason'    => $result['error'],
                    'scan_type' => $scanType,
                ]);

                return response()->json([
                    'success' => false,
                    'error'   => $result['error'],
                    'message' => $message,
                ], 503);
            }

            // Gemini could not produce any parseable text at all.
            if ($normalized === [] && $result['raw_text'] === '') {
                $scan = $this->smartScanService->createScan($userId, $scanType, $imagePath, [
                    'confidence' => 0,
                    'raw_text'   => '',
                ]);
                $scan->update(['status' => SmartScan::STATUS_FAILED]);
                $this->smartScanService->deleteImage($imagePath);

                AuditLogger::log('smart_scan.failed', 'smart_scan', $scan->id, 'scan failed', [
                    'scan_type' => $scanType,
                    'reason'    => 'unreadable',
                ]);

                return response()->json([
                    'success' => false,
                    'message' => 'لم نتمكن من قراءة البيانات من هذه الصورة. أعد التصوير بإضاءة أفضل وبدون انعكاس.',
                ], 422);
            }

            $scan = $this->smartScanService->createScan($userId, $scanType, $imagePath, [
                'confidence' => $result['confidence'],
                'raw_text'   => $result['raw_text'],
                'fields'     => $result['fields'] ?? [],
            ], $normalized);

            $items = $scan->items()->get();
            $uncertainCount = $items->filter(fn ($i) => $i->isUncertain())->count();

            AuditLogger::log('smart_scan.processed', 'smart_scan', $scan->id, 'scan processed', [
                'scan_type'  => $scanType,
                'items'      => $items->count(),
                'uncertain'  => $uncertainCount,
                'confidence' => $result['confidence'],
            ]);

            return response()->json([
                'success'    => true,
                'scan'       => $scan,
                'items'      => $items,
                'preview_url'=> asset('storage/' . $imagePath),
                'uncertain_count' => $uncertainCount,
                'message'    => $uncertainCount > 0
                    ? "وجدنا {$uncertainCount} عنصر غير مؤكد — راجعه يدوياً قبل التأكيد."
                    : 'تم تحليل المستند بنجاح. راجع النتائج قبل التأكيد.',
            ]);
        } catch (\Exception $e) {
            if ($imagePath) {
                $this->smartScanService->deleteImage($imagePath);
            }
            return response()->json([
                'success' => false,
                'message' => 'فشل تحليل المستند: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * POST /pharmacy/smart-scan/{id}/draft
     * Persist review overrides without touching inventory. Non-owned item ids
     * are rejected (403). Image is kept so the review can be reopened.
     */
    public function saveDraft(Request $request, int $id)
    {
        $scan = SmartScan::forUser(Auth::id())->findOrFail($id);

        if (!in_array($scan->status, [SmartScan::STATUS_PROCESSED, SmartScan::STATUS_DRAFT], true)) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن تعديل هذا المسح في حالته الحالية.',
            ], 409);
        }

        $request->validate([
            'items'            => 'required|array|max:200',
            'items.*.id'       => 'required|integer',
            'items.*.name'     => 'sometimes|required|string|max:255',
            'items.*.barcode'  => 'sometimes|nullable|string|max:100',
            'items.*.quantity' => 'sometimes|integer|min:1|max:100000',
            'items.*.price'    => 'sometimes|numeric|min:0|max:99999999',
            'items.*.retail_price' => 'sometimes|nullable|numeric|min:0|max:99999999',
            'items.*.batch_number' => 'sometimes|nullable|string|max:100',
            'items.*.expiry_date'  => 'sometimes|nullable|date',
        ]);

        $ownedIds = $scan->items()->pluck('id')->flip();

        try {
            DB::transaction(function () use ($scan, $request, $ownedIds) {
                foreach ($request->input('items', []) as $edit) {
                    $lineId = (int) $edit['id'];
                    if (!$ownedIds->has($lineId)) {
                        throw new SmartScanException('أحد العناصر لا ينتمي لهذا المسح.', 403, 'draft_not_owned');
                    }

                    $update = [];
                    if (array_key_exists('name', $edit)) {
                        $update['name'] = trim((string) $edit['name']);
                    }
                    if (array_key_exists('barcode', $edit)) {
                        $update['barcode'] = trim((string) $edit['barcode']) ?: null;
                    }
                    if (array_key_exists('quantity', $edit)) {
                        $update['quantity'] = min(max((int) $edit['quantity'], 1), 100000);
                    }
                    if (array_key_exists('price', $edit)) {
                        $update['price'] = max((float) $edit['price'], 0);
                    }
                    if (array_key_exists('retail_price', $edit)) {
                        $update['retail_price'] = $edit['retail_price'] === null ? null : max((float) $edit['retail_price'], 0);
                    }
                    if (array_key_exists('batch_number', $edit)) {
                        $update['batch_number'] = trim((string) $edit['batch_number']) ?: null;
                    }
                    if (array_key_exists('expiry_date', $edit)) {
                        $update['expiry_date'] = $edit['expiry_date'] ?: null;
                    }
                    if ($update) {
                        \App\Models\SmartScanItem::where('id', $lineId)->update($update);
                    }
                }

                $scan->update(['status' => SmartScan::STATUS_DRAFT]);
            });
        } catch (SmartScanException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], $e->httpStatus());
        }

        AuditLogger::log('smart_scan.draft', 'smart_scan', $scan->id, 'scan saved as draft');

        return response()->json([
            'success' => true,
            'scan'    => $scan->fresh('items'),
            'message' => 'حُفظت المراجعة كمسودة.',
        ]);
    }

    /**
     * POST /pharmacy/smart-scan/{id}/confirm
     *
     * Atomic + idempotent. The entire confirmation (plan-cap check, product
     * creation, inventory rows, item flags, status transition) commits or
     * rolls back as ONE transaction. Replays return 200 with no writes;
     * rejected states map to 403/409/422. The image is deleted and the
     * audit event written ONLY after the transaction commits.
     */
    public function confirm(Request $request, int $id)
    {
        set_time_limit(240);

        $request->validate([
            'items'            => 'required|array|max:200',
            'items.*.id'       => 'required|integer',
            'items.*.name'     => 'sometimes|required|string|max:255',
            'items.*.barcode'  => 'sometimes|nullable|string|max:100',
            'items.*.quantity' => 'sometimes|integer|min:1|max:100000',
            'items.*.price'    => 'sometimes|numeric|min:0|max:99999999',
            'items.*.retail_price' => 'sometimes|nullable|numeric|min:0|max:99999999',
            'items.*.batch_number' => 'sometimes|nullable|string|max:100',
            'items.*.expiry_date'  => 'sometimes|nullable|date',
        ]);

        try {
            $result = $this->smartScanService->confirmScan($id, $request->input('items', []), Auth::user());
        } catch (SmartScanException $e) {
            // If the rare rollback-race fired, the winner may have already
            // confirmed this scan — surface the idempotent success instead of
            // leaving the client to retry blindly.
            if ($e->reason() === 'race') {
                $scan = SmartScan::forUser(Auth::id())->find($id);
                if ($scan && $scan->status === SmartScan::STATUS_CONFIRMED) {
                    return response()->json([
                        'success'   => true,
                        'already_confirmed' => true,
                        'message'   => 'تم تأكيد المسح بنجاح — لا يُضاف المخزون مرة أخرى.',
                    ], 200);
                }
            }

            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->httpStatus());
        }

        // ── Post-commit (never before): image cleanup + audit event ──
        $scan = SmartScan::forUser(Auth::id())->find($id);

        if ($result['status'] === 'already_confirmed') {
            return response()->json([
                'success'   => true,
                'already_confirmed' => true,
                'message'   => 'تم تأكيد المسح مسبقاً — لم تتم أي إضافة إضافية.',
            ], 200);
        }

        if ($scan) {
            $this->smartScanService->deleteImage($scan->image_path);
        }

        try {
            AuditLogger::log('smart_scan.confirmed', 'smart_scan', $id, 'scan confirmed → inventory', [
                'items_committed'  => $result['added'] + $result['existing'],
                'created_products' => $result['created_products'],
                'scan_type'        => $scan?->scan_type,
            ]);
        } catch (\Throwable $e) {
            // Audit logging must never fail a committed confirmation.
            \Illuminate\Support\Facades\Log::warning('SmartScan audit failed', ['error' => $e->getMessage()]);
        }

        $details = [];
        if ($result['added'] > 0) {
            $details[] = $result['added'] . ' دفعة مخزون جديدة';
        }
        if ($result['existing'] > 0) {
            $details[] = $result['existing'] . ' دفعة موجودة تمت زيادة كميتها';
        }
        $message = 'تم تأكيد المسح وإضافة المخزون.';
        if ($details) {
            $message .= ' (' . implode('، ', $details) . ').';
        }

        return response()->json([
            'success'          => true,
            'message'          => $message,
            'added'            => $result['added'],
            'existing'         => $result['existing'],
            'created_products' => $result['created_products'],
        ]);
    }

    /**
     * POST /pharmacy/smart-scan/{id}/cancel
     * Discards a review. Nothing was written; temp image is removed.
     */
    public function cancel(Request $request, int $id)
    {
        $scan = SmartScan::forUser(Auth::id())->findOrFail($id);

        if ($scan->status === SmartScan::STATUS_CONFIRMED) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن إلغاء مسح تم تأكيده — المخزون أُضيف بالفعل.',
            ], 409);
        }

        $scan->update(['status' => SmartScan::STATUS_CANCELLED]);
        $this->smartScanService->deleteImage($scan->image_path);

        AuditLogger::log('smart_scan.cancelled', 'smart_scan', $scan->id, 'scan cancelled');

        return response()->json([
            'success' => true,
            'message' => 'تم إلغاء المسح.',
        ]);
    }

    /**
     * GET /pharmacy/smart-scan/{id}
     * Return a single scan (with items + extracted data) scoped to the owned
     * pharmacy. PROCESSED/DRAFT scans can be reopened for review; CONFIRMED /
     * CANCELLED / FAILED scans are served read-only (`read_only: true`). The
     * preview URL is omitted once the temp image has been deleted.
     */
    public function show(Request $request, int $id)
    {
        $scan = SmartScan::with('items')
            ->forUser(Auth::id())
            ->findOrFail($id);

        $items = $scan->items;
        $uncertainCount = $items->filter(fn ($i) => $i->isUncertain())->count();

        $previewUrl = null;
        if ($scan->image_path && Storage::disk('public')->exists($scan->image_path)) {
            $previewUrl = asset('storage/' . $scan->image_path);
        }

        return response()->json([
            'success'    => true,
            'scan'       => $scan,
            'items'      => $items,
            'preview_url'=> $previewUrl,
            'uncertain_count' => $uncertainCount,
            'read_only'  => in_array($scan->status, [
                SmartScan::STATUS_CONFIRMED,
                SmartScan::STATUS_CANCELLED,
                SmartScan::STATUS_FAILED,
            ], true),
        ]);
    }

    /**
     * GET /pharmacy/smart-scan/history
     */
    public function history(Request $request)
    {
        $scans = SmartScan::withCount('items')
            ->forUser(Auth::id())
            ->orderByDesc('id')
            ->paginate($request->per_page ?? 20);

        return response()->json($scans);
    }

    /**
     * GET /pharmacy/smart-scan/{id}/sell-plan
     * Read-only: resolve a prescription's items against the pharmacy's real
     * in-stock inventory (available / alternative / unavailable). Never writes.
     */
    public function sellPlan(Request $request, int $id)
    {
        set_time_limit(120);

        $scan = SmartScan::forUser(Auth::id())->findOrFail($id);

        if ($scan->scan_type !== SmartScan::TYPE_PRESCRIPTION) {
            return response()->json([
                'success' => false,
                'message' => 'البيع من المسح الذكي متاح للوصفات الطبية فقط.',
            ], 422);
        }

        if (!in_array($scan->status, [SmartScan::STATUS_PROCESSED, SmartScan::STATUS_DRAFT], true)) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن بيع هذه الوصفة في حالتها الحالية.',
            ], 409);
        }

        $items = $this->smartScanService->sellPlan($id, Auth::user());

        AuditLogger::log('smart_scan.sell_plan', 'smart_scan', $scan->id, 'prescription sell plan');

        return response()->json([
            'success' => true,
            'scan_id' => (int) $scan->id,
            'items'   => $items,
        ]);
    }

    /**
     * POST /pharmacy/smart-scan/{id}/sell
     * Records restock-purchase notifications for the unavailable prescription
     * items the pharmacist explicitly asked for. The sale itself still goes
     * through the normal POS checkout — no inventory mutation happens here.
     */
    public function sell(Request $request, int $id)
    {
        $request->validate([
            'restock_item_ids'   => 'sometimes|array|max:100',
            'restock_item_ids.*' => 'integer',
        ]);

        $scan = SmartScan::forUser(Auth::id())->findOrFail($id);

        if ($scan->scan_type !== SmartScan::TYPE_PRESCRIPTION) {
            return response()->json([
                'success' => false,
                'message' => 'البيع من المسح الذكي متاح للوصفات الطبية فقط.',
            ], 422);
        }

        $result = $this->smartScanService->recordRestockRequests(
            $id,
            Auth::user(),
            $request->input('restock_item_ids', [])
        );

        AuditLogger::log('smart_scan.sell_restock', 'smart_scan', $scan->id, 'restock notifications', [
            'created' => $result['created'],
        ]);

        return response()->json([
            'success'               => true,
            'notifications_created' => $result['created'],
            'message' => $result['created'] > 0
                ? "أُنشئ {$result['created']} طلب شراء — سيُعلمك النظام عند تجهيز الطلب."
                : 'لا يوجد طلبات شراء جديدة.',
        ]);
    }
}
