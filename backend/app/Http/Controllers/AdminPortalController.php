<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\AdminEvent;
use App\Models\AdminEventDelivery;
use App\Models\Payment;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\SupportMessage;
use App\Models\User;
use App\Models\UpgradeRequest;
use App\Notifications\AppNotification;
use App\Services\AdminAuthorization;
use App\Services\AuditLogger;
use App\Services\PlanLimits;
use App\Services\SubscriptionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AdminPortalController extends Controller
{
    protected SubscriptionService $subscriptions;

    public function __construct(SubscriptionService $subscriptions)
    {
        $this->subscriptions = $subscriptions;
    }

    // ─────────────────────────────── HELPERS ───────────────────────────────
    private function guardFull(): void
    {
        if (!AdminAuthorization::isFullAdmin(Auth::user())) {
            abort(403, 'هذا الإجراء لا يسمح به لدور الدعم.');
        }
    }

    private function me()
    {
        return Auth::user();
    }

    // ─────────────────────────────── PROFILE ───────────────────────────────
    public function meInfo()
    {
        $u = $this->me();
        return response()->json([
            'user' => $u,
            'capabilities' => AdminAuthorization::capabilities($u),
        ]);
    }

    // ─────────────────────────────── DASHBOARD ─────────────────────────────
    public function dashboard()
    {
        $today = today();

        $totalUsers = User::whereIn('role', ['pharmacy', 'drug_store', 'store', 'supplier', 'cashier', 'worker', 'captain'])->count();
        $pharmacies = User::where('role', 'pharmacy')->count();
        $drugStores = User::where('role', 'drug_store')->count();
        $suppliers = User::where('role', 'supplier')->count();
        $suspended = User::whereNotNull('suspended_at')->count();

        $subs = Subscription::with('plan')->get();
        $active = 0;
        $expired = 0;
        $expiring = 0;
        foreach ($subs as $s) {
            $st = SubscriptionService::statusOf($s)['status'];
            if ($st === 'active') $active++;
            elseif ($st === 'expiring_soon') $expiring++;
            elseif ($st === 'expired') $expired++;
        }

        $monthlyRevenue = (float) Payment::where('status', 'paid')
            ->whereYear('created_at', now()->year)
            ->whereMonth('created_at', now()->month)
            ->sum('amount');

        $yearlyRevenue = (float) Payment::where('status', 'paid')
            ->whereYear('created_at', now()->year)
            ->sum('amount');

        $pendingUpgrades = UpgradeRequest::where('status', 'pending')->count();
        $pendingPayments = Payment::where('status', 'pending')->count();

        // Expiring subscriptions (within next 7 days) with user/plan for drill-down
        $expiringSubs = Subscription::with(['user', 'plan'])
            ->where('status', 'active')
            ->whereDate('ends_at', '>=', today())
            ->whereDate('ends_at', '<=', today()->addDays(7))
            ->latest('ends_at')
            ->take(10)
            ->get()
            ->map(function ($s) {
                return [
                    'id' => $s->id,
                    'user_name' => $s->user?->name,
                    'user_email' => $s->user?->email,
                    'plan_name' => $s->plan?->name,
                    'ends_at' => $s->ends_at?->toDateString(),
                    'days_remaining' => (int) today()->diffInDays($s->ends_at, false),
                ];
            });

        $pendingUpgradeList = UpgradeRequest::with('user')->where('status', 'pending')
            ->latest()->take(10)->get()->map(function ($r) {
                return [
                    'id' => $r->id,
                    'user_name' => $r->user?->name,
                    'user_email' => $r->user?->email,
                    'plan' => $r->plan,
                    'requested_plan' => $r->plan,
                    'created_at' => $r->created_at,
                ];
            });


        // Revenue chart (last 12 months)
        $revenueLabels = [];
        $revenueData = [];
        $subLabels = [];
        $subData = [];
        for ($i = 11; $i >= 0; $i--) {
            $d = now()->subMonths($i);
            $label = $d->format('Y-m');
            $revenueLabels[] = $d->translatedFormat('M Y');
            $revenueData[] = (float) Payment::where('status', 'paid')
                ->whereYear('created_at', $d->year)->whereMonth('created_at', $d->month)->sum('amount');
            $subLabels[] = $d->translatedFormat('M Y');
            $subData[] = Subscription::whereYear('created_at', $d->year)->whereMonth('created_at', $d->month)->count();
        }

        // Recent activity: union of audit actions (most recent 15)
        $recent = AuditLog::orderBy('created_at', 'desc')->take(15)->get()->map(function ($a) {
            return [
                'id' => $a->id,
                'action' => $a->action,
                'actor_name' => $a->actor_name,
                'target_label' => $a->target_label,
                'metadata' => $a->metadata,
                'created_at' => $a->created_at,
            ];
        });

        $payload = [
            'stats' => [
                'total_users' => $totalUsers,
                'pharmacies' => $pharmacies,
                'drug_stores' => $drugStores,
                'suppliers' => $suppliers,
                'suspended' => $suspended,
                'active_subscriptions' => $active,
                'expired_subscriptions' => $expired,
                'expiring_subscriptions' => $expiring,
                'monthly_revenue' => $monthlyRevenue,
                'yearly_revenue' => $yearlyRevenue,
                'pending_upgrades' => $pendingUpgrades,
                'pending_payments' => $pendingPayments,
            ],
            'revenue_chart' => ['labels' => $revenueLabels, 'data' => $revenueData],
            'subscriptions_chart' => ['labels' => $subLabels, 'data' => $subData],
            'recent_activity' => $recent,
            'expiring_subscriptions' => $expiringSubs,
            'pending_upgrade_requests' => $pendingUpgradeList,
        ];

        if (!AdminAuthorization::can(Auth::user(), 'view.payments')) {
            unset($payload['stats']['monthly_revenue'], $payload['stats']['yearly_revenue'], $payload['stats']['pending_payments']);
            unset($payload['revenue_chart']);
        }
        if (!AdminAuthorization::can(Auth::user(), 'view.upgrade_requests')) {
            unset($payload['stats']['pending_upgrades'], $payload['pending_upgrade_requests']);
        }
        if (!AdminAuthorization::can(Auth::user(), 'view.audit_log')) {
            unset($payload['recent_activity']);
        }

        return response()->json($payload);
    }

    // ─────────────────────────────── USERS ─────────────────────────────
    public function users(Request $request)
    {
        $query = User::query()
            ->whereIn('role', ['pharmacy', 'drug_store', 'store', 'supplier', 'cashier', 'worker', 'captain'])
            ->with(['subscriptions' => fn ($q) => $q->with('plan')->latest('id')->take(1)]);

        $search = trim((string) $request->input('search'));
        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%")
                    ->orWhere('store_name', 'like', "%{$search}%");
            });
        }

        $filter = $request->input('filter');
        if ($filter === 'pharmacy') $query->where('role', 'pharmacy');
        elseif ($filter === 'drug_store') $query->where('role', 'drug_store');
        elseif ($filter === 'supplier') $query->where('role', 'supplier');
        elseif ($filter === 'active') $query->whereNull('suspended_at');
        elseif ($filter === 'suspended') $query->whereNotNull('suspended_at');
        elseif ($filter === 'trial') $query->whereHas('subscriptions', fn ($q) => $q->whereHas('plan', fn ($p) => $p->where('is_trial', true)));
        elseif ($filter === 'expired') {
            $query->whereDoesntHave('subscriptions', fn ($q) => $q->where('status', 'active')->whereDate('ends_at', '>=', today()));
        }

        $users = $query->orderBy('created_at', 'desc')->paginate($request->input('per_page', 15));

        $users->getCollection()->transform(function ($u) {
            $u->subscription = SubscriptionService::latestFor($u);
            if ($u->subscription) {
                $u->subscription->computed = SubscriptionService::statusOf($u->subscription);
            }
            $u->is_suspended = $u->isSuspended();
            $u->last_login_at = $u->last_login;
            return $u;
        });

        return response()->json($users);
    }

    public function userShow(Request $request, $id)
    {
        $user = User::with(['parent', 'subscriptions.plan'])->findOrFail($id);

        $data = [
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'role' => $user->role,
                'store_name' => $user->store_name,
                'store_color' => $user->store_color,
                'parent_id' => $user->parent_id,
                'parent' => $user->parent ? ['id' => $user->parent->id, 'name' => $user->parent->name] : null,
                'created_at' => $user->created_at,
                'last_login' => $user->last_login,
                'is_suspended' => $user->isSuspended(),
                'suspended_at' => $user->suspended_at,
            ],
            'subscription' => $this->subscriptionDetail($user),
            'orders_summary' => $this->ordersSummary($user),
            'branches' => $user->role === 'pharmacy'
                ? \App\Models\Warehouse::where('user_id', $id)->get(['id', 'name', 'is_main', 'is_active'])
                : [],
        ];

        if (AdminAuthorization::can(Auth::user(), 'view.payments')) {
            $data['payments'] = Payment::with('plan')->where('user_id', $id)->orderBy('created_at', 'desc')->get();
        }
        if (AdminAuthorization::can(Auth::user(), 'view.audit_log')) {
            $data['audit_log'] = AuditLog::where('target_type', 'user')->where('target_id', $id)
                ->orderBy('created_at', 'desc')->get(['actor_name', 'action', 'target_label', 'metadata', 'created_at']);
        }
        if (AdminAuthorization::can(Auth::user(), 'view.payments')) {
            $data['email_summary'] = [
                'events' => AdminEvent::where('account_user_id', $user->id)->count(),
                'skipped' => AdminEvent::where('account_user_id', $user->id)->where('email_status', 'skipped')->count(),
                'sent' => AdminEventDelivery::whereHas('event', fn ($q) => $q->where('account_user_id', $user->id))->where('status', 'sent')->count(),
                'queued' => AdminEventDelivery::whereHas('event', fn ($q) => $q->where('account_user_id', $user->id))->whereIn('status', ['queued', 'pending'])->count(),
                'failed' => AdminEventDelivery::whereHas('event', fn ($q) => $q->where('account_user_id', $user->id))->where('status', 'failed')->count(),
            ];
        }

        return response()->json($data);
    }

    private function subscriptionDetail(User $user): ?array
    {
        $sub = SubscriptionService::latestFor($user);
        if (!$sub) {
            return null;
        }
        $computed = SubscriptionService::statusOf($sub);
        $plan = $sub->plan;
        $planData = AdminAuthorization::can(Auth::user(), 'view.payments')
            ? $plan
            : ($plan ? [
                'id' => $plan->id,
                'name' => $plan->name,
                'limits' => $plan->limits,
                'max_products' => $plan->max_products,
                'max_users' => $plan->max_users,
                'max_branches' => $plan->max_branches,
                'max_warehouses' => $plan->max_warehouses,
            ] : null);

        return [
            'id' => $sub->id,
            'plan' => $planData,
            'status' => $sub->status,
            'computed_status' => $computed['status'],
            'starts_at' => $sub->starts_at,
            'ends_at' => $sub->ends_at,
            'days_remaining' => $computed['days_remaining'],
        ];
    }

    private function ordersSummary(User $user): array
    {
        $placedOrders = $user->pharmacyOrders();
        $receivedOrders = $user->drugStoreOrders();
        $assignedOrders = $user->supplierOrders();
        $latestOrderAt = collect([
            (clone $placedOrders)->max('created_at'),
            (clone $receivedOrders)->max('created_at'),
            (clone $assignedOrders)->max('created_at'),
        ])->filter()->sort()->last();
        $latestProductAt = $user->products()->max('updated_at');
        $activityAt = collect([$user->last_login, $latestOrderAt, $latestProductAt, $user->created_at])
            ->filter()
            ->map(fn ($date) => \Illuminate\Support\Carbon::parse($date))
            ->sortBy(fn ($date) => $date->getTimestamp())
            ->last()?->toISOString();

        return [
            'orders_placed' => $placedOrders->count(),
            'orders_received' => $receivedOrders->count(),
            'orders_assigned' => $assignedOrders->count(),
            'products' => $user->products()->count(),
            'marketplace_listings' => $user->marketplaceListings()->count(),
            'warehouses' => \App\Models\Warehouse::where('user_id', $user->id)->count(),
            'subordinates' => $user->subordinates()->count(),
            'clients' => \App\Models\Client::where('user_id', $user->id)->count(),
            'last_order_at' => $latestOrderAt,
            'last_product_at' => $latestProductAt,
            'last_activity_at' => $activityAt,
        ];
    }

    public function supportMessages(Request $request)
    {
        if (!AdminAuthorization::can($request->user(), 'view.support')) {
            abort(403, 'لا تملك صلاحية عرض رسائل الدعم.');
        }

        $query = SupportMessage::with('user:id,name,email,phone,role')
            ->orderByRaw("CASE status WHEN 'open' THEN 0 ELSE 1 END")
            ->latest('id');
        if ($request->filled('status') && in_array($request->status, ['open', 'replied', 'closed'], true)) {
            $query->where('status', $request->status);
        }

        return response()->json($query->paginate(min(100, max(1, (int) $request->input('per_page', 20)))));
    }

    public function replySupportMessage(Request $request, int $id)
    {
        if (!AdminAuthorization::can($request->user(), 'reply.support')) {
            abort(403, 'لا تملك صلاحية الرد على رسائل الدعم.');
        }

        $validated = $request->validate(['reply' => 'required|string|max:5000']);
        $message = SupportMessage::with('user')->findOrFail($id);
        $message->update(['reply' => trim($validated['reply']), 'status' => 'replied']);
        $message->user?->notify(new AppNotification(
            'support_reply',
            'وصلك رد من الدعم',
            'تم الرد على طلب الدعم: ' . $message->subject,
            '/support'
        ));

        AuditLogger::log('support.reply', 'support_message', $message->id, $message->subject, [
            'support_user_id' => $message->user_id,
        ]);

        return response()->json(['message' => 'تم حفظ الرد.', 'support' => $message->fresh()->load('user:id,name,email,phone,role')]);
    }

    // ─────────────────────────────── USER ACTIONS ─────────────────────
    public function userSuspend(Request $request, $id)
    {
        $this->guardFull();
        $user = User::findOrFail($id);
        if (AdminAuthorization::isAdmin($user)) {
            return response()->json(['message' => 'لا يمكن إيقاف حساب إداري.'], 422);
        }
        $was = $user->isSuspended();
        $user->suspended_at = $was ? null : now();
        $user->save();

        AuditLogger::log($was ? 'user.reactivate' : 'user.suspend', 'user', $user->id, $user->name);

        return response()->json(['message' => $was ? 'تم إعادة تفعيل الحساب.' : 'تم إيقاف الحساب.', 'suspended' => !$was]);
    }

    public function userExtend(Request $request, $id)
    {
        $this->guardFull();
        $request->validate(['days' => 'required|integer|min:1|max:3650']);
        $user = User::findOrFail($id);
        $sub = SubscriptionService::latestFor($user);
        if (!$sub) {
            $plan = Plan::where('is_trial', false)->where('is_active', true)->first() ?? Plan::first();
            $sub = $this->subscriptions->activate($user, $plan, $request->days);
        } else {
            $sub = $this->subscriptions->extend($sub, (int) $request->days);
        }
        return response()->json(['message' => 'تم تمديد الاشتراك.', 'subscription' => $sub]);
    }

    public function userChangePlan(Request $request, $id)
    {
        $this->guardFull();
        $request->validate(['plan_id' => 'required|exists:plans,id']);
        $user = User::findOrFail($id);
        $sub = SubscriptionService::latestFor($user);
        $plan = Plan::findOrFail($request->plan_id);

        if (!$sub) {
            $sub = $this->subscriptions->activate($user, $plan, $plan->duration_days ?: 30);
        } else {
            $sub = $this->subscriptions->changePlan($sub, $plan);
        }
        return response()->json(['message' => 'تم تغيير الباقة.', 'subscription' => $sub]);
    }

    public function userReset(Request $request, $id)
    {
        $this->guardFull();
        $request->validate(['days' => 'nullable|integer|min:1|max:3650']);
        $user = User::findOrFail($id);
        $sub = SubscriptionService::latestFor($user);
        if (!$sub) {
            return response()->json(['message' => 'لا يوجد اشتراك لإعادة ضبطه.'], 422);
        }
        $sub = $this->subscriptions->reset($sub, $request->input('days'));
        return response()->json(['message' => 'تمت إعادة ضبط الاشتراك.', 'subscription' => $sub]);
    }

    // ─────────────────────── ADMIN ACCOUNT MANAGEMENT ─────────────────
    // Adding/removing admin accounts and changing admin roles is strictly a
    // super_admin affair. The `super.only` middleware enforces this on every
    // route below; guardSuper() is a second line of defence.
    private function guardSuper(): void
    {
        if (!AdminAuthorization::isSuperAdmin(Auth::user())) {
            abort(403, 'هذه العملية لا يسمح بها إلا للمشرف العام.');
        }
    }

    public function adminList(Request $request)
    {
        $this->guardSuper();
        $query = User::whereIn('role', ['super_admin', 'admin', 'support_admin']);

        $search = trim((string) $request->input('search'));
        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        $roleFilter = $request->input('role');
        if (in_array($roleFilter, ['super_admin', 'admin', 'support_admin'], true)) {
            $query->where('role', $roleFilter);
        }

        $users = $query->orderByRaw("CASE role WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 WHEN 'support_admin' THEN 2 ELSE 3 END")
            ->orderBy('created_at', 'desc')
            ->paginate($request->input('per_page', 15));

        $users->getCollection()->transform(function ($u) {
            $u->is_suspended = $u->isSuspended();
            $u->last_login_at = $u->last_login;
            return $u;
        });

        return response()->json($users);
    }

    public function adminStore(Request $request)
    {
        $this->guardSuper();
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|in:admin,support_admin',
        ]);

        $user = User::create([
            'name' => trim($request->name),
            'email' => trim($request->email),
            'password' => $request->password,
            'role' => $request->role,
            'parent_id' => null,
        ]);

        AuditLogger::log('admin.create', 'user', $user->id, $user->name, [
            'role' => $user->role,
            'by' => Auth::user()->name,
        ]);

        return response()->json(['message' => 'تم إنشاء حساب الإدارة.', 'user' => $user], 201);
    }

    public function adminUpdateRole(Request $request, $id)
    {
        $this->guardSuper();
        $request->validate(['role' => 'required|in:admin,support_admin,super_admin']);

        $target = User::findOrFail($id);
        if (!AdminAuthorization::isAdmin($target)) {
            return response()->json(['message' => 'هذا الحساب ليس حسابًا إداريًا.'], 422);
        }
        if ($target->id === Auth::id()) {
            return response()->json(['message' => 'لا يمكنك تعديل دور حسابك الحالي.'], 422);
        }

        $newRole = $request->role;

        // Prevent lockout: cannot demote the last super_admin.
        if ($target->role === 'super_admin' && $newRole !== 'super_admin') {
            $totalSuper = User::where('role', 'super_admin')->count();
            if ($totalSuper <= 1) {
                return response()->json(['message' => 'لا يمكن إزالة آخر مشرف عام من النظام.'], 422);
            }
        }

        $oldRole = $target->role;
        $target->role = $newRole;
        $target->save();

        AuditLogger::log('admin.role_change', 'user', $target->id, $target->name, [
            'from' => $oldRole,
            'to' => $newRole,
            'by' => Auth::user()->name,
        ]);

        return response()->json(['message' => 'تم تغيير دور الحساب.', 'user' => $target]);
    }

    public function adminToggleSuspend(Request $request, $id)
    {
        $this->guardSuper();
        $target = User::findOrFail($id);
        if (!AdminAuthorization::isAdmin($target)) {
            return response()->json(['message' => 'هذا الحساب ليس حسابًا إداريًا.'], 422);
        }
        if ($target->id === Auth::id()) {
            return response()->json(['message' => 'لا يمكنك تعطيل حسابك الحالي.'], 422);
        }
        if (!$target->isSuspended() && $target->role === 'super_admin') {
            $totalSuper = User::where('role', 'super_admin')->count();
            if ($totalSuper <= 1) {
                return response()->json(['message' => 'لا يمكن تعطيل آخر مشرف عام.'], 422);
            }
        }

        $was = $target->isSuspended();
        $target->suspended_at = $was ? null : now();
        $target->save();

        AuditLogger::log($was ? 'admin.reactivate' : 'admin.suspend', 'user', $target->id, $target->name, [
            'by' => Auth::user()->name,
        ]);

        return response()->json([
            'message' => $was ? 'تمت إعادة تفعيل الحساب.' : 'تم تعطيل الحساب.',
            'suspended' => !$was,
        ]);
    }

    public function adminDestroy($id)
    {
        $this->guardSuper();
        $target = User::findOrFail($id);
        if ($target->id === Auth::id()) {
            return response()->json(['message' => 'لا يمكنك حذف حسابك الحالي.'], 422);
        }
        if (!AdminAuthorization::isAdmin($target)) {
            return response()->json(['message' => 'هذا الحساب ليس حسابًا إداريًا.'], 422);
        }
        if ($target->role === 'super_admin') {
            return response()->json(['message' => 'لا يمكن حذف حساب مشرف عام.'], 422);
        }

        $name = $target->name;
        // Revoke API tokens then delete.
        $target->tokens()->delete();
        $target->delete();

        AuditLogger::log('admin.delete', 'user', $id, $name, [
            'by' => Auth::user()->name,
        ]);

        return response()->json(['message' => 'تم حذف الحساب.']);
    }

    // ─────────────────────────────── SUBSCRIPTIONS ────────────────────
    public function subscriptions(Request $request)
    {
        $query = Subscription::with(['user', 'plan'])->orderBy('created_at', 'desc');

        $filter = $request->input('filter');
        $all = $query->get();

        $mapped = $all->map(function ($s) {
            $computed = SubscriptionService::statusOf($s);
            $s->computed = $computed;
            return $s;
        });

        if ($filter && $filter !== 'all') {
            $mapped = $mapped->filter(fn ($s) => $s->computed['status'] === $filter)->values();
        }

        $page = max(1, (int) $request->input('page', 1));
        $per = max(1, (int) $request->input('per_page', 15));
        $total = $mapped->count();
        $items = $mapped->forPage($page, $per)->values();

        return response()->json([
            'data' => $items,
            'current_page' => $page,
            'last_page' => max(1, (int) ceil($total / $per)),
            'per_page' => $per,
            'total' => $total,
        ]);
    }

    public function subscriptionAction(Request $request, $id)
    {
        $this->guardFull();
        $request->validate(['action' => 'required|in:activate,cancel,suspend,reactivate,reset']);
        $sub = Subscription::findOrFail($id);
        $action = $request->action;

        $result = match ($action) {
            'activate' => $this->subscriptions->reactivate($sub),
            'cancel' => $this->subscriptions->cancel($sub),
            'suspend' => $this->subscriptions->suspend($sub),
            'reactivate' => $this->subscriptions->reactivate($sub),
            'reset' => $this->subscriptions->reset($sub, $request->input('days')),
            default => $this->subscriptions->reset($sub),
        };

        return response()->json(['message' => 'تم تنفيذ الإجراء.', 'subscription' => $result]);
    }

    // ─────────────────────────────── PLANS ────────────────────────────
    public function plans()
    {
        $this->guardFull();
        $plans = Plan::orderBy('monthly_price')->orderBy('price')->get();
        $plans->each(function ($p) {
            $p->subscribers = $p->subscriptions()->count();
        });
        return response()->json($plans);
    }

    public function storePlan(Request $request)
    {
        $this->guardFull();
        $data = $this->validatePlan($request);
        $plan = Plan::create([
            'name' => $data['name'],
            'slug' => $data['slug'] ?: Str::slug($data['name']),
            'description' => $data['description'] ?? null,
            'price' => $data['monthly_price'] ?? 0,
            'monthly_price' => $data['monthly_price'] ?? null,
            'yearly_price' => $data['yearly_price'] ?? null,
            'drug_store_monthly_price' => $data['drug_store_monthly_price'] ?? null,
            'drug_store_yearly_price' => $data['drug_store_yearly_price'] ?? null,
            'duration_days' => $data['duration_days'] ?? 30,
            'max_products' => $data['max_products'] ?? null,
            'max_users' => $data['max_users'] ?? null,
            'max_branches' => $data['max_branches'] ?? null,
            'max_warehouses' => $data['max_warehouses'] ?? null,
            'features' => $data['features'] ?? [],
            'limits' => $data['limits'] ?? null,
            'is_trial' => (bool) ($data['is_trial'] ?? false),
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);
        AuditLogger::log('plan.create', 'plan', $plan->id, $plan->name, ['price' => $plan->monthly_price]);
        return response()->json(['message' => 'تم إنشاء الباقة.', 'plan' => $plan], 201);
    }

    public function updatePlan(Request $request, $id)
    {
        $this->guardFull();
        $plan = Plan::findOrFail($id);
        $data = $this->validatePlan($request, false);
        $plan->update(array_merge([
            'name' => $data['name'],
            'slug' => (array_key_exists('slug', $data) ? $data['slug'] : $plan->slug) ?: Str::slug($data['name']),
            'description' => $data['description'] ?? $plan->description,
            'price' => $data['monthly_price'] ?? $plan->monthly_price ?? $plan->price,
            'monthly_price' => $data['monthly_price'] ?? $plan->monthly_price,
            'yearly_price' => $data['yearly_price'] ?? $plan->yearly_price,
            'drug_store_monthly_price' => array_key_exists('drug_store_monthly_price', $data) ? $data['drug_store_monthly_price'] : $plan->drug_store_monthly_price,
            'drug_store_yearly_price' => array_key_exists('drug_store_yearly_price', $data) ? $data['drug_store_yearly_price'] : $plan->drug_store_yearly_price,
            'duration_days' => $data['duration_days'] ?? $plan->duration_days,
            'max_products' => array_key_exists('max_products', $data) ? $data['max_products'] : $plan->max_products,
            'max_users' => array_key_exists('max_users', $data) ? $data['max_users'] : $plan->max_users,
            'max_branches' => array_key_exists('max_branches', $data) ? $data['max_branches'] : $plan->max_branches,
            'max_warehouses' => array_key_exists('max_warehouses', $data) ? $data['max_warehouses'] : $plan->max_warehouses,
            'features' => array_key_exists('features', $data) ? ($data['features'] ?? []) : $plan->features,
            'limits' => array_key_exists('limits', $data) ? $data['limits'] : $plan->limits,
            'is_trial' => array_key_exists('is_trial', $data) ? (bool) $data['is_trial'] : $plan->is_trial,
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : $plan->is_active,
        ], []));
        AuditLogger::log('plan.update', 'plan', $plan->id, $plan->name);
        return response()->json(['message' => 'تم تحديث الباقة.', 'plan' => $plan]);
    }

    public function deactivatePlan(Request $request, $id)
    {
        $this->guardFull();
        $plan = Plan::findOrFail($id);
        if ($plan->subscriptions()->exists()) {
            $plan->safeDeactivate();
            AuditLogger::log('plan.deactivate', 'plan', $plan->id, $plan->name);
            return response()->json(['message' => 'تم تعطيل الباقة (بدون حذف) نظراً لارتباطها باشتراكات.']);
        }
        $plan->update(['is_active' => false, 'deactivated_at' => now()]);
        AuditLogger::log('plan.deactivate', 'plan', $plan->id, $plan->name);
        return response()->json(['message' => 'تم تعطيل الباقة.']);
    }

    public function activatePlan(Request $request, $id)
    {
        $this->guardFull();
        $plan = Plan::findOrFail($id);
        $plan->update(['is_active' => true, 'deactivated_at' => null]);
        AuditLogger::log('plan.activate', 'plan', $plan->id, $plan->name);
        return response()->json(['message' => 'تم تفعيل الباقة.']);
    }

    private function validatePlan(Request $request, bool $required = true): array
    {
        $rules = [
            'name' => 'required|string|max:255',
            'slug' => 'nullable|string|max:80',
            'description' => 'nullable|string|max:1000',
            'monthly_price' => 'nullable|numeric|min:0',
            'yearly_price' => 'nullable|numeric|min:0',
            'drug_store_monthly_price' => 'nullable|numeric|min:0',
            'drug_store_yearly_price' => 'nullable|numeric|min:0',
            'duration_days' => 'nullable|integer|min:1',
            'max_products' => 'nullable|integer|min:0',
            'max_users' => 'nullable|integer|min:0',
            'max_branches' => 'nullable|integer|min:0',
            'max_warehouses' => 'nullable|integer|min:0',
            'features' => 'nullable|array',
            'limits' => 'nullable|array',
            'is_trial' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
        ];
        return $request->validate($rules);
    }

    // ─────────────────────────────── PAYMENTS ─────────────────────────
    public function payments(Request $request)
    {
        $query = Payment::with(['user', 'plan']);
        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }
        if ($request->filled('search')) {
            $s = $request->search;
            $query->whereHas('user', fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%"));
        }
        $payments = $query->orderBy('created_at', 'desc')->paginate($request->input('per_page', 15));
        return response()->json($payments);
    }

    public function storePayment(Request $request)
    {
        $this->guardFull();
        $data = $request->validate([
            'user_id' => 'required|exists:users,id',
            'amount' => 'required|numeric|min:0.01',
            'currency' => 'nullable|string|max:10',
            'method' => 'required|in:manual,cash,bank',
            'status' => 'required|in:pending,paid',
            'plan_id' => 'nullable|exists:plans,id',
            'subscription_id' => 'nullable|exists:subscriptions,id',
            'transaction_id' => 'nullable|string|max:100',
            'notes' => 'nullable|string|max:1000',
            'days' => 'nullable|integer|min:1',
        ]);

        // Backend resolves user, never trusts price/plan from frontend blindly.
        return DB::transaction(function () use ($data) {
            $user = User::findOrFail($data['user_id']);
            $payment = Payment::create([
                'user_id' => $user->id,
                'subscription_id' => $data['subscription_id'] ?? null,
                'plan_id' => $data['plan_id'] ?? null,
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'USD',
                'method' => $data['method'],
                'status' => $data['status'],
                'transaction_id' => $data['transaction_id'] ?? null,
                'notes' => $data['notes'] ?? null,
                'recorded_by' => Auth::id(),
                'paid_at' => $data['status'] === 'paid' ? now() : null,
            ]);

            AuditLogger::log('payment.create', 'payment', $payment->id, $user->name, [
                'user_id' => $user->id,
                'amount' => $payment->amount,
                'method' => $payment->method,
            ]);

            // If recorded as paid, drive the subscription lifecycle.
            if ($data['status'] === 'paid') {
                $this->applyPaidPayment($user, $data, $payment);
            }

            return response()->json(['message' => 'تم تسجيل الدفعة.', 'payment' => $payment->fresh(['user', 'plan'])], 201);
        });
    }

    private function applyPaidPayment(User $user, array $data, Payment $payment): void
    {
        $sub = null;
        $planId = $data['plan_id'] ?? $payment->plan_id;
        $days = isset($data['days']) && $data['days'] ? (int) $data['days'] : 0;

        if ($data['subscription_id'] ?? null) {
            $sub = Subscription::find($data['subscription_id']);
        }
        if (!$sub) {
            $sub = SubscriptionService::latestFor($user);
        }

        $plan = $planId ? Plan::find($planId) : ($sub?->plan ?? null);
        if (!$plan) {
            $plan = Plan::where('is_trial', false)->where('is_active', true)->first() ?? Plan::first();
            if (!$plan) {
                return;
            }
        }

        $periodDays = $days ?: ((($data['billing'] ?? $payment->billing) === 'yearly') ? 365 : ($plan->duration_days ?: 30));
        if ($sub) {
            if ($sub->status === 'active' && $sub->plan_id === $plan->id) {
                $this->subscriptions->extend($sub, $periodDays);
            } else {
                $this->subscriptions->changePlan($sub, $plan, $periodDays);
            }
        } else {
            $this->subscriptions->activate($user, $plan, $periodDays);
        }
    }

    public function paymentDecision(Request $request, $id)
    {
        $this->guardFull();
        $request->validate(['action' => 'required|in:approve,reject']);

        return DB::transaction(function () use ($id, $request) {
            $payment = Payment::with('user')->lockForUpdate()->findOrFail($id);
            $action = $request->action;
            if ($payment->method !== 'manual') {
                return response()->json(['message' => 'تأكيد دفعات البوابة يصل من مزود الدفع فقط.'], 422);
            }
            if ($payment->status !== 'pending') {
                return response()->json(['message' => 'تمت معالجة طلب الدفع مسبقاً.'], 422);
            }
            if ($action === 'approve') {
                $payment->update(['status' => 'paid', 'paid_at' => now()]);
                $this->applyPaidPayment($payment->user, ['plan_id' => $payment->plan_id, 'billing' => $payment->billing], $payment);
                $message = 'تم اعتماد الدفعة وتفعيل الاشتراك.';
            } else {
                $payment->update(['status' => 'rejected']);
                $message = 'تم رفض الدفعة.';
                $payment->user?->notify(new AppNotification(
                    'payment_rejected',
                    'لم يتم اعتماد طلب الدفع',
                    'لم يتم اعتماد طلب دفع الاشتراك. تواصل مع الدعم إذا كنت قد أتممت التحويل.',
                    '/subscription'
                ));
            }

            AuditLogger::log('payment.' . $action, 'payment', $payment->id, $payment->user?->name, [
                'user_id' => $payment->user_id,
                'amount' => $payment->amount,
            ]);

            return response()->json(['message' => $message, 'payment' => $payment->fresh(['user', 'plan'])]);
        });
    }

    public function sendNotification(Request $request)
    {
        $this->guardFull();
        $data = $request->validate([
            'audience' => 'required|in:all,user',
            'user_id' => 'required_if:audience,user|nullable|integer|exists:users,id',
            'title' => 'required|string|min:3|max:120',
            'message' => 'required|string|min:3|max:2000',
            'type' => 'required|in:info,warning,success',
            'link' => ['nullable', 'string', 'max:255', function ($attribute, $value, $fail) {
                if ($value !== null && (!str_starts_with($value, '/') || str_starts_with($value, '//'))) {
                    $fail('الرابط يجب أن يكون مساراً داخلياً داخل التطبيق.');
                }
            }],
        ]);

        $query = User::whereIn('role', ['pharmacy', 'drug_store', 'store', 'supplier', 'cashier', 'worker', 'captain'])
            ->whereNull('suspended_at');
        if ($data['audience'] === 'user') {
            $query->whereKey($data['user_id']);
            if (!$query->exists()) {
                return response()->json(['message' => 'الحساب غير نشط أو غير متاح لاستلام الإشعار.'], 422);
            }
        }

        $sent = 0;
        $query->orderBy('id')->chunkById(200, function ($users) use ($data, &$sent) {
            foreach ($users as $user) {
                $user->notify(new AppNotification($data['type'], trim($data['title']), trim($data['message']), $data['link'] ?? null));
                $sent++;
            }
        });

        AuditLogger::log('notification.broadcast', 'notification', null, $data['title'], [
            'audience' => $data['audience'],
            'user_id' => $data['user_id'] ?? null,
            'recipient_count' => $sent,
            'type' => $data['type'],
        ]);

        return response()->json(['message' => 'تم إرسال الإشعار.', 'recipients' => $sent], 201);
    }

    // ─────────────────────────────── UPGRADE REQUESTS ─────────────────
    public function upgradeRequests(Request $request)
    {
        $query = UpgradeRequest::with(['user', 'admin'])->orderBy('created_at', 'desc');
        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }
        $items = $query->get()->map(function ($req) {
            $req->phone = $req->user?->phone;
            $req->store_name = $req->user?->store_name;
            return $req;
        });
        return response()->json(['data' => $items]);
    }

    public function upgradeApprove(Request $request, $id)
    {
        $this->guardFull();
        $req = UpgradeRequest::where('id', $id)->where('status', 'pending')->firstOrFail();
        $user = User::findOrFail($req->user_id);

        // Resolve the plan strictly by slug. A plan is NEVER derived from the
        // user's role and approving a plan never mutates the role.
        $planSlug = strtolower(trim((string) $req->plan));
        $plan = Plan::where('slug', $planSlug)->first();

        DB::transaction(function () use ($req, $user, $plan, $planSlug) {
            if ($plan) {
                $sub = SubscriptionService::latestFor($user);
                if ($sub) {
                    $this->subscriptions->changePlan($sub, $plan);
                } else {
                    $this->subscriptions->activate($user, $plan, $plan->duration_days ?: 30);
                }
            }

            $req->status = 'accepted';
            $req->admin_id = Auth::id();
            $req->save();

            AuditLogger::log('upgrade.approve', 'upgrade_request', $req->id, $user->name, [
                'user_id' => $user->id,
                'plan_slug' => $planSlug,
                'resolved' => $plan?->id,
            ]);

            $user->notify(new AppNotification(
                'upgrade_approved',
                'تم اعتماد طلب الترقية',
                'تم اعتماد ترقية حسابك إلى باقة ' . ($plan?->name ?? $planSlug) . '.',
                '/dashboard'
            ));
        });

        return response()->json(['message' => 'تم اعتماد طلب الترقية وتطبيق الباقة.', 'request' => $req->fresh(['user', 'admin'])]);
    }

    public function upgradeReject(Request $request, $id)
    {
        $this->guardFull();
        $req = UpgradeRequest::where('id', $id)->where('status', 'pending')->firstOrFail();
        $req->status = 'declined';
        $req->admin_id = Auth::id();
        $req->save();

        AuditLogger::log('upgrade.reject', 'upgrade_request', $req->id, $req->user?->name, ['user_id' => $req->user_id]);
        $req->user?->notify(new AppNotification('upgrade_rejected', 'تم رفض طلب الترقية', 'نعتذر، لم يتم اعتماد طلب الترقية الخاص بك.'));

        return response()->json(['message' => 'تم رفض طلب الترقية.', 'request' => $req->fresh(['user'])]);
    }

    // ─────────────────────────────── IMPERSONATION ────────────────────
    public function impersonate(Request $request, $id)
    {
        $this->guardFull();
        $target = User::findOrFail($id);
        if (AdminAuthorization::isAdmin($target)) {
            return response()->json(['message' => 'لا يمكن الدخول كحساب إداري.'], 422);
        }

        $admin = Auth::user();
        $token = $target->createToken('impersonation')->plainTextToken;

        AuditLogger::log('impersonation.start', 'user', $target->id, $target->name, [
            'admin_id' => $admin->id,
            'admin_name' => $admin->name,
        ]);

        return response()->json([
            'token' => $token,
            'user' => $target,
            'impersonated_by' => $admin,
        ]);
    }

    public function leaveImpersonation(Request $request)
    {
        $adminId = (int) $request->input('admin_id');
        $admin = User::find($adminId);
        if (!$admin || !AdminAuthorization::isFullAdmin($admin)) {
            return response()->json(['message' => 'مرجع المدير غير صالح.'], 422);
        }

        // Invalidate all impersonation tokens of the currently-authenticated (target) user.
        if ($request->user()) {
            $request->user()->tokens()->where('name', 'impersonation')->delete();
        }

        $token = $admin->createToken('auth_token')->plainTextToken;

        AuditLogger::log('impersonation.end', 'user', $admin->id, $admin->name, ['admin_id' => $admin->id]);

        return response()->json(['token' => $token, 'user' => $admin]);
    }

    // ─────────────────────────────── AUDIT LOG ────────────────────────
    public function auditLog(Request $request)
    {
        $query = AuditLog::query();
        if ($request->filled('action')) {
            $query->where('action', 'like', "%{$request->action}%");
        }
        if ($request->filled('search')) {
            $s = $request->search;
            $query->where(function ($q) use ($s) {
                $q->where('actor_name', 'like', "%{$s}%")
                    ->orWhere('target_label', 'like', "%{$s}%")
                    ->orWhere('target_type', 'like', "%{$s}%");
            });
        }
        $logs = $query->orderBy('created_at', 'desc')->paginate($request->input('per_page', 20));
        return response()->json($logs);
    }

    // ─────────────────────────────── NOTIFICATIONS & SETTINGS ────────
    public function adminNotifications(Request $request)
    {
        $admins = User::whereIn('role', ['admin', 'super_admin', 'support_admin'])->get();
        $legacy = \DB::table('notifications')
            ->whereIn('notifiable_id', $admins->pluck('id'))
            ->where('notifiable_type', \App\Models\User::class)
            ->orderBy('created_at', 'desc')
            ->get()
            ->map(fn ($n) => [
                'id' => $n->id,
                'type' => json_decode($n->data, true)['type'] ?? 'info',
                'title' => json_decode($n->data, true)['title'] ?? '',
                'message' => json_decode($n->data, true)['message'] ?? '',
                'action_url' => json_decode($n->data, true)['link'] ?? null,
                'created_at' => $n->created_at,
                'source' => 'notification',
            ]);

        $eventsQuery = AdminEvent::with(['account:id,name,role', 'deliveries:id,admin_event_id,status,sent_at'])
            ->latest('id');
        if (AdminAuthorization::isSupportAdmin($request->user())) {
            $eventsQuery->whereIn('type', ['support', 'support.requested', 'support.escalated']);
            $supportTypes = ['support', 'support_request', 'support_ticket', 'account.message'];
            $legacy = $legacy->filter(fn ($item) => in_array($item['type'], $supportTypes, true));
        }

        $events = $eventsQuery->limit(50)->get()->map(fn ($event) => [
            'id' => 'event-' . $event->id,
            'type' => $event->type,
            'title' => $event->title,
            'message' => $event->message,
            'action_url' => $event->action_url,
            'created_at' => $event->created_at,
            'source' => 'event',
            'account' => $event->account ? ['id' => $event->account->id, 'name' => $event->account->name, 'role' => $event->account->role] : null,
            'email_status' => AdminAuthorization::can($request->user(), 'view.payments') ? $event->email_status : null,
            'email_deliveries' => AdminAuthorization::can($request->user(), 'view.payments')
                ? $event->deliveries->groupBy('status')->map->count()
                : null,
        ]);

        $items = $events->concat($legacy)->sortByDesc('created_at')->take(50)->values();

        return response()->json($items);
    }

    public function getSettings()
    {
        $this->guardFull();
        $keys = ['support_email', 'support_phone', 'platform_name', 'currency', 'require_subscription', 'registration_open'];
        $settings = [];
        foreach ($keys as $k) {
            $settings[$k] = \App\Models\Setting::get($k, $k === 'require_subscription' ? '1' : ($k === 'registration_open' ? '1' : null));
        }
        return response()->json($settings);
    }

    public function updateSettings(Request $request)
    {
        $this->guardFull();
        $data = $request->validate([
            'support_email' => 'nullable|email|max:255',
            'support_phone' => 'nullable|string|max:40',
            'platform_name' => 'nullable|string|max:255',
            'currency' => 'nullable|string|max:10',
            'require_subscription' => 'nullable|boolean',
            'registration_open' => 'nullable|boolean',
        ]);
        foreach ($data as $k => $v) {
            if ($v === null) continue;
            \App\Models\Setting::set($k, is_bool($v) ? ($v ? '1' : '0') : $v);
        }
        AuditLogger::log('settings.update', 'settings', null, 'system', array_keys($data));
        return response()->json(['message' => 'تم حفظ الإعدادات.']);
    }
}
