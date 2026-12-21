<?php

namespace App\Http\Controllers;

use App\Models\UpgradeRequest;
use App\Models\User;
use App\Models\Plan;
use App\Models\Subscription;
use App\Notifications\AppNotification;
use App\Services\AdminEventService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class UpgradeRequestController extends Controller
{
    // Admin: send upgrade request to a store user
    public function send(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'user_id' => 'required|exists:users,id',
            'plan' => 'required|in:basic,pro',
            'note' => 'nullable|string|max:500',
        ]);

        $targetUser = User::find($request->user_id);

        if ($targetUser->role !== 'store') {
            return response()->json(['message' => 'هذا الحساب ليس متجر'], 422);
        }

        // Check for existing pending request
        $existing = UpgradeRequest::where('user_id', $targetUser->id)
            ->where('status', 'pending')
            ->first();

        if ($existing) {
            return response()->json(['message' => 'يوجد طلب ترقية معلق بالفعل لهذا المستخدم'], 422);
        }

        $upgradeRequest = UpgradeRequest::create([
            'user_id' => $targetUser->id,
            'admin_id' => Auth::id(),
            'plan' => $request->plan,
            'status' => 'pending',
            'note' => $request->note,
        ]);

        return response()->json([
            'message' => "تم إرسال طلب الترقية إلى {$targetUser->name}",
            'request' => $upgradeRequest->load('user'),
        ], 201);
    }

    // Store user: get pending request FROM admin (not self-requests)
    public function myPending()
    {
        $request = UpgradeRequest::where('user_id', Auth::id())
            ->where('status', 'pending')
            ->whereNotNull('admin_id')
            ->with('admin', 'user')
            ->latest()
            ->first();

        return response()->json(['request' => $request]);
    }

    // Store user: request upgrade themselves (sends to admin)
    public function selfRequest(Request $request)
    {
        $request->validate([
            'plan' => 'required|in:basic,pro,enterprise',
            'phone' => 'required|string|max:30',
            'store_name' => 'required|string|max:255',
        ]);

        $user = Auth::user();
        if ($user->role !== 'store') {
            return response()->json(['message' => 'هذا الحساب ليس متجر'], 422);
        }

        $existing = UpgradeRequest::where('user_id', $user->id)
            ->where('status', 'pending')
            ->first();

        if ($existing) {
            return response()->json(['message' => 'يوجد طلب ترقية معلق بالفعل'], 422);
        }

        $noteData = json_encode([
            'phone' => $request->phone,
            'store_name' => $request->store_name,
        ]);

        $upgradeRequest = UpgradeRequest::create([
            'user_id' => $user->id,
            'admin_id' => null,
            'plan' => $request->plan,
            'status' => 'pending',
            'note' => $noteData,
        ]);

        $planName = $request->plan === 'enterprise' ? 'المؤسساتي' : ($request->plan === 'pro' ? 'الاحترافي' : 'الأساسي');
        $upgradeMessage = "المتجر \"{$request->store_name}\" طلب ترقية إلى باقة {$planName}.";
        User::whereIn('role', ['super_admin', 'admin', 'support_admin'])->get()->each(
            fn (User $admin) => $admin->notify(new AppNotification(
                'upgrade_request', 'طلب ترقية جديد', $upgradeMessage, '/admin/upgrade-requests',
            )),
        );
        app(AdminEventService::class)->record(
            'upgrade.requested',
            'طلب ترقية جديد',
            $upgradeMessage,
            $user,
            ['plan' => $request->plan, 'phone' => $request->phone],
            '/admin/upgrade-requests',
            'upgrade.requested:' . $upgradeRequest->id,
        );

        return response()->json([
            'message' => 'تم إرسال طلب الترقية. المدير يراجعه الآن.',
            'request' => $upgradeRequest,
        ], 201);
    }

    // Store user: check my own self-request status
    public function mySelfRequest()
    {
        $request = UpgradeRequest::where('user_id', Auth::id())
            ->where('status', 'pending')
            ->whereNull('admin_id')
            ->latest()
            ->first();

        return response()->json(['request' => $request]);
    }

    // Store user: accept upgrade request (only admin-sent requests)
    public function accept($id)
    {
        $upgradeRequest = UpgradeRequest::where('id', $id)
            ->where('user_id', Auth::id())
            ->where('status', 'pending')
            ->whereNotNull('admin_id')
            ->first();

        if (!$upgradeRequest) {
            return response()->json(['message' => 'طلب الترقية غير موجود أو تم معالجته بالفعل'], 404);
        }

        $user = User::find(Auth::id());
        $user->role = 'pharmacy';
        $user->account_type = 'pharmacy';
        $user->save();

        // Create subscription
        $planMap = [
            'basic'      => 2,
            'pro'        => 3,
            'enterprise' => 4,
        ];
        $planId = $planMap[$upgradeRequest->plan] ?? 2;
        $plan = Plan::find($planId);
        $duration = $plan ? $plan->duration_days : 30;
        $startsAt = now()->startOfDay();

        // Deactivate any existing subscriptions (trial or expired)
        Subscription::where('user_id', $user->id)->update(['status' => 'inactive']);

        Subscription::create([
            'user_id'   => $user->id,
            'plan_id'   => $planId,
            'starts_at' => $startsAt->toDateString(),
            'ends_at'   => $startsAt->copy()->addDays($duration)->toDateString(),
            'status'    => 'active',
        ]);

        $upgradeRequest->status = 'accepted';
        $upgradeRequest->save();

        return response()->json([
            'message' => 'تم قبول طلب الترقية! حسابك الآن صيدلية.',
            'user' => $user,
        ]);
    }

    // Store user: decline upgrade request (only admin-sent requests)
    public function decline($id)
    {
        $upgradeRequest = UpgradeRequest::where('id', $id)
            ->where('user_id', Auth::id())
            ->where('status', 'pending')
            ->whereNotNull('admin_id')
            ->first();

        if (!$upgradeRequest) {
            return response()->json(['message' => 'طلب الترقية غير موجود أو تم معالجته بالفعل'], 404);
        }

        $upgradeRequest->status = 'declined';
        $upgradeRequest->save();

        return response()->json(['message' => 'تم رفض طلب الترقية']);
    }

    // Admin: list all requests (any status)
    public function listAll()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $requests = UpgradeRequest::with('user', 'admin')
            ->latest()
            ->get()
            ->map(function ($req) {
                $noteData = null;
                if ($req->note) {
                    $decoded = json_decode($req->note, true);
                    if ($decoded && isset($decoded['phone'])) {
                        $noteData = $decoded;
                    }
                }
                $req->phone = $noteData['phone'] ?? $req->user->phone ?? null;
                $req->store_name = $noteData['store_name'] ?? $req->user->store_name ?? null;
                return $req;
            });

        return response()->json($requests);
    }

    // Admin: cancel a pending request
    public function cancel($id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $upgradeRequest = UpgradeRequest::where('id', $id)
            ->where('status', 'pending')
            ->first();

        if (!$upgradeRequest) {
            return response()->json(['message' => 'الطلب غير موجود أو تم معالجته'], 404);
        }

        $upgradeRequest->status = 'declined';
        $upgradeRequest->save();

        return response()->json(['message' => 'تم إلغاء طلب الترقية']);
    }

    // Admin: approve a pending self-request → convert store to pharmacy
    public function adminApprove($id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $upgradeRequest = UpgradeRequest::where('id', $id)
            ->where('status', 'pending')
            ->first();

        if (!$upgradeRequest) {
            return response()->json(['message' => 'الطلب غير موجود أو تم معالجته بالفعل'], 404);
        }

        $user = User::find($upgradeRequest->user_id);
        if (!$user) {
            return response()->json(['message' => 'المستخدم غير موجود'], 404);
        }

        // Update phone and store_name from note JSON
        $noteData = null;
        if ($upgradeRequest->note) {
            $decoded = json_decode($upgradeRequest->note, true);
            if ($decoded && isset($decoded['phone'])) {
                $noteData = $decoded;
            }
        }

        if ($noteData) {
            if (!empty($noteData['phone'])) $user->phone = $noteData['phone'];
            if (!empty($noteData['store_name'])) $user->store_name = $noteData['store_name'];
        }

        // Convert to pharmacy
        $user->role = 'pharmacy';
        $user->account_type = 'pharmacy';
        $user->save();

        // Map plan name to Plan id
        $planMap = [
            'basic'      => 2,  // الأساسي
            'pro'        => 3,  // الاحترافي
            'enterprise' => 4,  // المؤسساتي
        ];
        $planId = $planMap[$upgradeRequest->plan] ?? 2;
        $plan = Plan::find($planId);
        $duration = $plan ? $plan->duration_days : 30;
        $startsAt = now()->startOfDay();

        // Deactivate any existing subscriptions (trial or expired)
        Subscription::where('user_id', $user->id)->update(['status' => 'inactive']);

        // Create active subscription
        Subscription::create([
            'user_id'   => $user->id,
            'plan_id'   => $planId,
            'starts_at' => $startsAt->toDateString(),
            'ends_at'   => $startsAt->copy()->addDays($duration)->toDateString(),
            'status'    => 'active',
        ]);

        // Mark request as accepted
        $upgradeRequest->status = 'accepted';
        $upgradeRequest->admin_id = Auth::id();
        $upgradeRequest->save();

        // Notify the store user
        $planName = $plan ? $plan->name : 'الأساسي';
        $user->notify(new AppNotification(
            'upgrade_approved',
            'تمت ترقية حسابك',
            "تمت ترقية حسابك إلى صيدلية بنجاح! الباقة: {$planName} — مدة {$duration} يوم.",
            '/dashboard'
        ));

        return response()->json([
            'message' => "تم تحويل {$user->name} إلى صيدلية مع باقة {$planName} لمدة {$duration} يوم",
            'user' => $user,
        ]);
    }
}
