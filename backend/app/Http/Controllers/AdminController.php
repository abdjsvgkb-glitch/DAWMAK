<?php

namespace App\Http\Controllers;

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Task;
use App\Models\User;
use App\Models\Order;
use App\Models\Product;
use App\Models\Client;
use App\Models\Delivery;
use App\Models\Rating;
use App\Models\SupportMessage;
use App\Models\UpgradeRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;

class AdminController extends Controller
{
    public function createUser(Request $request)
    {
        if (!in_array(Auth::user()->role, ['admin', 'super_admin', 'drug_store', 'pharmacy'], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $normalizedRole = $this->normalizeRole((string) $request->input('role'));

        $name = trim((string) $request->input('name'));
        $email = trim((string) $request->input('email'));
        $password = (string) $request->input('password');

        if ($name === '' || $email === '' || strlen($password) < 8) {
            return response()->json([
                'message' => 'البيانات غير مكتملة.',
                'errors' => [
                    'name' => $name === '' ? ['الاسم مطلوب.'] : [],
                    'email' => $email === '' ? ['البريد الإلكتروني مطلوب.'] : [],
                    'password' => strlen($password) < 8 ? ['كلمة المرور يجب أن تكون 8 أحرف على الأقل.'] : [],
                ],
            ], 422);
        }

        if (User::where('email', $email)->exists()) {
            return response()->json([
                'message' => 'البريد الإلكتروني مستخدم بالفعل.',
                'errors' => ['email' => ['هذا البريد مستخدم من قبل.']],
            ], 422);
        }

        if (!in_array($normalizedRole, ['supplier', 'cashier', 'worker', 'captain'], true)) {
            return response()->json([
                'message' => 'الدور المحدد غير صحيح.',
                'errors' => ['role' => ['اختار مجهز أو كاشير أو عامل أو مندوب.']],
            ], 422);
        }

        if (Auth::user()->role === 'pharmacy' && $normalizedRole !== 'cashier') {
            return response()->json([
                'message' => 'الصيدلية يمكنها إضافة حسابات كاشير فقط.',
                'errors' => ['role' => ['الصيدلية يمكنها إضافة كاشير فقط.']],
            ], 422);
        }

        $userData = [
            'name' => $request->name,
            'email' => $request->email,
            'password' => Hash::make($request->password),
            'role' => $normalizedRole,
        ];

        if (in_array(Auth::user()->role, ['drug_store', 'pharmacy'], true)) {
            $userData['parent_id'] = Auth::id();
        } else {
            $userData['parent_id'] = null;
        }

        $user = User::create($userData);

        return response()->json($user, 201);
    }

    public function getUsers()
    {
        if (!in_array(Auth::user()->role, ['admin', 'super_admin', 'drug_store', 'pharmacy'], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $users = User::whereIn('role', ['supplier', 'cashier', 'worker', 'captain', 'store']);

        if (in_array(Auth::user()->role, ['drug_store', 'pharmacy'], true)) {
            $users->where('parent_id', Auth::id());
        } elseif (Auth::user()->role === 'admin') {
            $users->where(function ($query) {
                $query->whereNull('parent_id')->orWhere('parent_id', '>', 0);
            });
        }

        $users = $users->orderBy('name')->get();

        return response()->json($users);
    }

    public function upgradeUserRole(Request $request)
    {
        if (!\App\Services\AdminAuthorization::isFullAdmin(Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'user_id' => 'required|exists:users,id',
            'new_role' => 'required|in:pharmacy,drug_store,store,supplier,cashier,worker,captain',
        ]);

        $targetUser = User::find($request->user_id);
        if (\App\Services\AdminAuthorization::isAdmin($targetUser)) {
            return response()->json(['message' => 'لا يمكن تغيير دور حساب إداري.'], 403);
        }
        $newRole = $this->normalizeRole($request->new_role);
        $oldRole = $targetUser->role;

        $targetUser->role = $newRole;
        $targetUser->save();

        return response()->json([
            'message' => "تم تغيير دور {$targetUser->name} من {$oldRole} إلى {$newRole}",
            'user' => $targetUser,
        ]);
    }

    public function getSuppliers()
    {
        if (!in_array(Auth::user()->role, ['admin', 'pharmacy', 'cashier', 'drug_store', 'supplier'], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $users = User::query()
            ->where(function ($query) {
                $query->whereIn('role', ['supplier', 'drug_store'])
                    ->orWhereIn('role', ['مجهز', 'المجهز', 'مذخر'])
                    ->orWhere('role', 'LIKE', '%supplier%')
                    ->orWhere('role', 'LIKE', '%drug_store%');
            })
            // Suspended accounts should never be offered as an order
            // destination - they previously still showed up in the list.
            ->whereNull('suspended_at')
            ->where('id', '!=', Auth::id());

        if (Auth::user()->role === 'drug_store') {
            $users->where('parent_id', Auth::id());
        }

        $users = $users->orderBy('name')->get(['id', 'name', 'email', 'role']);

        $users->transform(function ($user) {
            $user->role = $this->normalizeRole($user->role);

            return $user;
        });

        return response()->json($users);
    }

    public function assignTask(Request $request)
    {
        if (!in_array(Auth::user()->role, ['admin', 'drug_store'], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'worker_id' => 'required|exists:users,id',
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
        ]);

        if (Auth::user()->role === 'drug_store') {
            $worker = User::find($request->worker_id);
            if (!$worker || $worker->parent_id !== Auth::id()) {
                return response()->json([
                    'message' => 'العامل المحدد غير تابع لمخزنك.',
                ], 422);
            }
        }

        $task = Task::create([
            'admin_id' => Auth::id(),
            'worker_id' => $request->worker_id,
            'title' => $request->title,
            'description' => $request->description,
            'status' => 'pending',
        ]);

        return response()->json($task->load('worker', 'admin'), 201);
    }

    public function getTasks()
    {
        if (!in_array(Auth::user()->role, ['admin', 'drug_store'], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $tasks = Task::with('worker', 'admin');

        if (Auth::user()->role === 'drug_store') {
            $tasks->where('admin_id', Auth::id());
        }

        $tasks = $tasks->latest()->get();

        return response()->json($tasks);
    }

    public function getPharmacies()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $pharmacies = User::where('role', 'pharmacy')
            ->with(['subscriptions' => function ($q) {
                $q->with('plan')->latest('id')->take(1);
            }])
            ->withCount('products')
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($pharmacies);
    }

    public function getDrugStores()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $drugStores = User::where('role', 'drug_store')
            ->with(['subscriptions' => function ($q) {
                $q->with('plan')->latest('id')->take(1);
            }])
            ->withCount('subordinates')
            ->withCount('products')
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($drugStores);
    }

    public function getDrugStoreAccounts($id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $drugStore = User::where('id', $id)->where('role', 'drug_store')->first();

        if (!$drugStore) {
            return response()->json(['message' => 'المذخر غير موجود.'], 404);
        }

        $accounts = User::where('parent_id', $id)
            ->whereIn('role', ['supplier', 'cashier', 'worker', 'captain'])
            ->orderBy('role')
            ->orderBy('name')
            ->get();

        return response()->json([
            'drug_store' => $drugStore,
            'accounts' => $accounts,
        ]);
    }

    public function cancelSubscription(Request $request, $id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $subscription = Subscription::with('plan')->find($id);

        if (!$subscription) {
            return response()->json(['message' => 'الاشتراك غير موجود.'], 404);
        }

        $subscription->update(['status' => 'cancelled']);

        return response()->json([
            'message' => "تم إلغاء اشتراك «{$subscription->plan->name}».",
            'subscription' => $subscription->fresh()->load('plan'),
        ]);
    }

    public function reactivateSubscription(Request $request, $id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $subscription = Subscription::with('plan')->find($id);

        if (!$subscription) {
            return response()->json(['message' => 'الاشتراك غير موجود.'], 404);
        }

        $newEnd = now()->addDays($subscription->plan->duration_days)->toDateString();

        $subscription->update([
            'status' => 'active',
            'ends_at' => $newEnd,
        ]);

        return response()->json([
            'message' => "تم إعادة تفعيل اشتراك «{$subscription->plan->name}» حتى {$newEnd}.",
            'subscription' => $subscription->fresh()->load('plan'),
        ]);
    }

    public function changePlan(Request $request, $id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'plan_id' => 'required|exists:plans,id',
        ]);

        $subscription = Subscription::with('plan')->find($id);

        if (!$subscription) {
            return response()->json(['message' => 'الاشتراك غير موجود.'], 404);
        }

        $plan = Plan::find($request->plan_id);
        $newEnd = now()->addDays($plan->duration_days)->toDateString();

        $subscription->update([
            'plan_id' => $plan->id,
            'status' => 'active',
            'ends_at' => $newEnd,
        ]);

        return response()->json([
            'message' => "تم تغيير الباقة إلى «{$plan->name}».",
            'subscription' => $subscription->fresh()->load('plan'),
        ]);
    }

    // ─── ADMIN OVERVIEW STATS ─────────────────────────────────────────
    public function getStats()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $totalPharmacies = User::where('role', 'pharmacy')->count();
        $totalDrugStores = User::where('role', 'drug_store')->count();
        $totalStores = User::where('role', 'store')->count();
        $totalSuppliers = User::where('role', 'supplier')->count();
        $totalCashiers = User::where('role', 'cashier')->count();
        $totalWorkers = User::where('role', 'worker')->count();
        $totalCaptains = User::where('role', 'captain')->count();
        $totalUsers = User::where('role', '!=', 'admin')->count();
        $suspendedUsers = User::whereNotNull('suspended_at')->count();

        $activeSubscriptions = Subscription::where('status', 'active')
            ->where('ends_at', '>=', now()->toDateString())->count();
        $cancelledSubscriptions = Subscription::where('status', 'cancelled')->count();
        $totalSubscriptions = Subscription::count();

        $totalOrders = Order::count();
        $pendingOrders = Order::where('status', 'pending')->count();
        $completedOrders = Order::where('status', 'completed')->count();
        $cancelledOrders = Order::where('status', 'cancelled')->count();
        $totalRevenue = (float) Order::where('status', 'completed')->sum('total_amount');

        $totalProducts = Product::count();
        $totalClients = Client::count();
        $totalDeliveries = Delivery::count();
        $pendingDeliveries = Delivery::where('status', 'pending')->count();
        $totalRatings = Rating::count();
        $avgRating = (float) Rating::avg('rating');
        $openSupport = SupportMessage::where('status', 'open')->count();
        $totalSupport = SupportMessage::count();
        $pendingUpgradeRequests = UpgradeRequest::where('status', 'pending')->count();

        return response()->json([
            'total_users' => $totalUsers,
            'total_pharmacies' => $totalPharmacies,
            'total_drug_stores' => $totalDrugStores,
            'total_stores' => $totalStores,
            'total_suppliers' => $totalSuppliers,
            'total_cashiers' => $totalCashiers,
            'total_workers' => $totalWorkers,
            'total_captains' => $totalCaptains,
            'suspended_users' => $suspendedUsers,
            'active_subscriptions' => $activeSubscriptions,
            'cancelled_subscriptions' => $cancelledSubscriptions,
            'total_subscriptions' => $totalSubscriptions,
            'total_orders' => $totalOrders,
            'pending_orders' => $pendingOrders,
            'completed_orders' => $completedOrders,
            'cancelled_orders' => $cancelledOrders,
            'total_revenue' => $totalRevenue,
            'total_products' => $totalProducts,
            'total_clients' => $totalClients,
            'total_deliveries' => $totalDeliveries,
            'pending_deliveries' => $pendingDeliveries,
            'total_ratings' => $totalRatings,
            'avg_rating' => round($avgRating, 1),
            'open_support' => $openSupport,
            'total_support' => $totalSupport,
            'pending_upgrade_requests' => $pendingUpgradeRequests,
        ]);
    }

    // ─── ALL ORDERS ────────────────────────────────────────────────────
    public function getAllOrders(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Order::with(['pharmacy', 'drugStore', 'supplier', 'orderItems.product'])
            ->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }
        if ($request->filled('pharmacy_id')) {
            $query->where('pharmacy_id', $request->pharmacy_id);
        }
        if ($request->filled('drug_store_id')) {
            $query->where('drug_store_id', $request->drug_store_id);
        }

        $orders = $query->paginate($request->get('per_page', 20));

        return response()->json($orders);
    }

    // ─── ALL PRODUCTS ──────────────────────────────────────────────────
    public function getAllProducts(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Product::with('user')->orderBy('created_at', 'desc');

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->user_id);
        }
        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'LIKE', "%{$search}%")
                  ->orWhere('scientific_name', 'LIKE', "%{$search}%")
                  ->orWhere('barcode', 'LIKE', "%{$search}%");
            });
        }

        $products = $query->paginate($request->get('per_page', 20));

        return response()->json($products);
    }

    // ─── ALL CLIENTS ───────────────────────────────────────────────────
    public function getAllClients(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Client::with('user')->orderBy('created_at', 'desc');

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->user_id);
        }

        $clients = $query->paginate($request->get('per_page', 20));

        return response()->json($clients);
    }

    // ─── ALL DELIVERIES ────────────────────────────────────────────────
    public function getAllDeliveries(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Delivery::with(['order', 'driver'])
            ->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $deliveries = $query->paginate($request->get('per_page', 20));

        return response()->json($deliveries);
    }

    // ─── ALL RATINGS ───────────────────────────────────────────────────
    public function getAllRatings(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Rating::with(['user', 'drugStore', 'order', 'product'])
            ->orderBy('created_at', 'desc');

        $ratings = $query->paginate($request->get('per_page', 20));

        return response()->json($ratings);
    }

    // ─── ALL SUPPORT MESSAGES ──────────────────────────────────────────
    public function getAllSupport(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = SupportMessage::with('user')->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $messages = $query->paginate($request->get('per_page', 20));

        return response()->json($messages);
    }

    // ─── REPLY TO SUPPORT ──────────────────────────────────────────────
    public function replySupport(Request $request, $id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate(['reply' => 'required|string']);

        $message = SupportMessage::findOrFail($id);
        $message->update([
            'reply' => $request->reply,
            'status' => 'replied',
        ]);

        return response()->json([
            'message' => 'تم الرد على الرسالة.',
            'support' => $message->fresh()->load('user'),
        ]);
    }

    // ─── ALL UPGRADE REQUESTS ──────────────────────────────────────────
    public function getAllUpgradeRequests(Request $request)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = UpgradeRequest::with(['user', 'admin'])->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $requests = $query->paginate($request->get('per_page', 20));

        $requests->getCollection()->transform(function ($req) {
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

    // ─── TOGGLE SUSPEND ────────────────────────────────────────────────
    public function toggleSuspend(Request $request, $id)
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $user = User::findOrFail($id);

        if ($user->role === 'admin') {
            return response()->json(['message' => 'لا يمكن تعليق حساب المدير.'], 422);
        }

        $user->suspended_at = $user->suspended_at ? null : now();
        $user->save();

        $status = $user->suspended_at ? 'معلّق' : 'نشط';
        return response()->json([
            'message' => "تم تحديث حالة حساب {$user->name} إلى {$status}.",
            'user' => $user->fresh(),
        ]);
    }

    // ─── DELETE USER ───────────────────────────────────────────────────
    /** Owner grants extra rights to one of their own cashiers. */
    public function setStaffPermissions(Request $request, $id)
    {
        $validated = $request->validate([
            'permissions' => 'present|array',
            'permissions.*' => 'string|in:add_stock',
        ]);
        $auth = Auth::user();
        $staff = User::findOrFail($id);

        if ($staff->role !== 'cashier' || ((int) $staff->parent_id !== (int) $auth->id && !\App\Services\AdminAuthorization::isFullAdmin($auth))) {
            return response()->json(['message' => 'غير مصرح.'], 403);
        }

        $staff->update(['permissions' => array_values(array_unique($validated['permissions']))]);

        return response()->json(['permissions' => $staff->permissions]);
    }

    public function deleteUser($id)
    {
        $auth = Auth::user();

        $user = User::findOrFail($id);

        if (!\App\Services\AdminAuthorization::isFullAdmin($auth)) {
            if (!in_array($auth->role, ['drug_store', 'pharmacy'], true) || $user->parent_id !== $auth->id) {
                return response()->json(['message' => 'Unauthorized'], 403);
            }
        }

        if (\App\Services\AdminAuthorization::isAdmin($user)) {
            return response()->json(['message' => 'لا يمكن حذف حساب المدير.'], 422);
        }

        $user->delete();

        return response()->json(['message' => "تم حذف الحساب {$user->name}."]);
    }

    // ─── STORES (role=store) ───────────────────────────────────────────
    public function getStores()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $stores = User::where('role', 'store')
            ->with(['subscriptions' => function ($q) {
                $q->with('plan')->latest('id')->take(1);
            }])
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($stores);
    }

    // ─── DRUG STORE ORDER COUNT ────────────────────────────────────────
    public function getDrugStoreStats()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $stores = User::where('role', 'drug_store')
            ->with(['subscriptions' => function ($q) {
                $q->with('plan')->latest('id')->take(1);
            }])
            ->withCount('subordinates')
            ->withCount('products')
            ->withCount('drugStoreOrders')
            ->withCount(['marketplaceListings'])
            ->withCount('deliveries')
            ->orderBy('created_at', 'desc')
            ->get();

        $stores->each(function ($store) {
            $store->total_orders_amount = (float) Order::where('drug_store_id', $store->id)
                ->where('status', 'completed')
                ->sum('total_amount');
        });

        return response()->json($stores);
    }

    // ─── PHARMACY DETAIL STATS ─────────────────────────────────────────
    public function getPharmacyStats()
    {
        if (Auth::user()->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $pharmacies = User::where('role', 'pharmacy')
            ->with(['subscriptions' => function ($q) {
                $q->with('plan')->latest('id')->take(1);
            }])
            ->withCount('products')
            ->withCount('pharmacyOrders')
            ->withCount('deliveries')
            ->orderBy('created_at', 'desc')
            ->get();

        $pharmacies->each(function ($ph) {
            $ph->total_orders_amount = (float) Order::where('pharmacy_id', $ph->id)
                ->where('status', 'completed')
                ->sum('total_amount');
            $ph->total_clients = Client::where('user_id', $ph->id)->count();
        });

        return response()->json($pharmacies);
    }

    private function normalizeRole(string $role): string
    {
        $role = trim($role);

        return match ($role) {
            'supplier', 'مجهز', 'المجهز' => 'supplier',
            'drug_store', 'drugstore', 'مذخر' => 'drug_store',
            'store', 'متجر' => 'store',
            'cashier', 'كاشير', 'كاشير مبيعات', 'sales_cashier' => 'cashier',
            'worker', 'عامل', 'employee' => 'worker',
            'captain', 'مندوب', 'driver', 'delivery' => 'captain',
            default => $role,
        };
    }
}
