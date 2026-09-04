<?php

namespace App\Http\Controllers;

use App\Models\Delivery;
use App\Models\Order;
use App\Models\Client;
use App\Models\User;
use App\Notifications\AppNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Auth;

class DeliveryController extends Controller
{
    private function notifyParty(?int $userId, string $type, string $title, string $message, ?string $link): void
    {
        if ($userId) {
            $user = User::find($userId);
            if ($user) {
                $user->notify(new AppNotification($type, $title, $message, $link));
            }
        }
    }

    private function notifyAccepted(Delivery $delivery): void
    {
        $order = $delivery->order;
        $driverName = $delivery->driver_name ?? 'المندوب';
        $this->notifyParty($order->pharmacy_id, 'delivery_accepted', 'قبل المندوب التوصيلة', "المندوب \"{$driverName}\" قبل توصيلة طلبك #{$order->id} — سيصل المخزن لاستلام الطلب.", '/marketplace');
        $this->notifyParty($order->drug_store_id, 'delivery_accepted', 'قبل المندوب التوصيلة', "المندوب \"{$driverName}\" قبل توصيلة الطلب #{$order->id}.", '/delivery');
    }

    private function notifyReceived(Delivery $delivery): void
    {
        $order = $delivery->order;
        $driverName = $delivery->driver_name ?? 'المندوب';
        $this->notifyParty($order->pharmacy_id, 'delivery_received', 'استلم المندوب طلبك', "المندوب \"{$driverName}\" استلم طلبك #{$order->id} ويتجه إليك الآن — تابع موقعه على الخريطة.", '/marketplace');
        $this->notifyParty($order->drug_store_id, 'delivery_received', 'انطلق المندوب بالتوصيلة', "المندوب \"{$driverName}\" استلم توصيلة الطلب #{$order->id} وانطلق.", '/delivery');
    }

    private function notifyDelivered(Delivery $delivery): void
    {
        $order = $delivery->order;
        $this->notifyParty($order->pharmacy_id, 'delivery_delivered', 'تم تسليم طلبك', "تم تسليم طلبك #{$order->id} بنجاح.", '/marketplace');
        $this->notifyParty($order->drug_store_id, 'delivery_delivered', 'اكتملت التوصيلة', "اكتملت توصيلة الطلب #{$order->id} — تم التسليم.", '/delivery');
    }

    private function notifyAssigned(Delivery $delivery): void
    {
        $order = $delivery->order;
        $this->notifyParty($delivery->driver_id, 'delivery_assigned', 'توصيلة جديدة', "عندك توصيلة جديدة لطلب #{$order->id} — افتح البوابة للموافقة أو الرفض.", '/captain');
    }

    private function ensureCaptainOwns(Delivery $delivery): void
    {
        $user = Auth::user();
        if ($user->role !== 'captain' || $delivery->driver_id !== $user->id) {
            abort(403, 'Unauthorized');
        }
    }
    private function orderBelongsToUser(Order $order, User $user): bool
    {
        if ($user->role === 'admin') {
            return true;
        }

        return in_array($user->id, [
            $order->drug_store_id,
            $order->pharmacy_id,
            $order->cashier_id,
            $order->supplier_id,
        ], true);
    }

    public function index()
    {
        $user = Auth::user();
        $query = Delivery::with(['order', 'driver']);

        $visibleOrderIds = null;

        switch ($user->role) {
            case 'admin':
                break;

            case 'drug_store':
                $query->whereHas('order', fn ($q) => $q->where('drug_store_id', $user->id));
                $visibleOrderIds = Order::whereIn('status', ['pending', 'accepted', 'preparing'])
                    ->where('drug_store_id', $user->id)->pluck('id');
                break;

            case 'pharmacy':
                $query->whereHas('order', fn ($q) => $q->where('pharmacy_id', $user->id));
                $visibleOrderIds = Order::whereIn('status', ['pending', 'accepted', 'preparing'])
                    ->where('pharmacy_id', $user->id)->pluck('id');
                break;

            case 'cashier':
                $query->whereHas('order', function ($q) use ($user) {
                    $q->where('cashier_id', $user->id);
                    if ($user->parent_id) {
                        $q->orWhere('drug_store_id', $user->parent_id);
                    }
                });
                $visibleOrderIds = Order::whereIn('status', ['pending', 'accepted', 'preparing'])
                    ->where(function ($q) use ($user) {
                        $q->where('cashier_id', $user->id);
                        if ($user->parent_id) {
                            $q->orWhere('drug_store_id', $user->parent_id);
                        }
                    })->pluck('id');
                break;

            case 'supplier':
                $query->whereHas('order', fn ($q) => $q->where('supplier_id', $user->id));
                $visibleOrderIds = Order::whereIn('status', ['pending', 'accepted', 'preparing'])
                    ->where('supplier_id', $user->id)->pluck('id');
                break;

            default:
                $query->where('driver_id', $user->id);
        }

        // Backfill: every visible non-completed order must have a delivery record,
        // otherwise it never appears in the delivery page.
        if ($visibleOrderIds !== null) {
            $existing = Delivery::whereIn('order_id', $visibleOrderIds)->pluck('order_id');
            foreach ($visibleOrderIds->diff($existing) as $orderId) {
                Delivery::firstOrCreate(
                    ['order_id' => $orderId],
                    ['status' => 'pending']
                );
            }
        }

        $deliveries = $query->orderBy('created_at', 'desc')->get();
        return response()->json($deliveries);
    }

    public function getMyDeliveries()
    {
        $user = Auth::user();
        if ($user->role !== 'captain') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        // Upgrade deliveries created before driver_id was introduced.
        Delivery::whereNull('driver_id')
            ->where('driver_name', $user->name)
            ->update(['driver_id' => $user->id]);
        
        $deliveries = Delivery::with(['order.client'])
            ->where(function ($query) use ($user) {
                $query->where('driver_id', $user->id)
                    // Keep deliveries created by the older name-only assignment
                    // visible while they are migrated to a real account ID.
                    ->orWhere(function ($legacyQuery) use ($user) {
                        $legacyQuery->whereNull('driver_id')
                            ->where('driver_name', $user->name);
                    });
            })
            ->orderBy('created_at', 'desc')
            ->get();
            
        return response()->json($deliveries);
    }

    public function getCaptains()
    {
        $query = User::where('role', 'captain');

        if (Auth::user()->role === 'drug_store') {
            // Own sub-captains + global (admin-created) captains with no parent
            $query->where(function ($q) {
                $q->where('parent_id', Auth::id())
                    ->orWhereNull('parent_id');
            });
        }

        $captains = $query->orderBy('name')->get(['id', 'name', 'email']);
        return response()->json($captains);
    }

    public function store(Request $request)
    {
        if ($request->driver_id === '') {
            $request->merge(['driver_id' => null]);
        }

        $request->validate([
            'order_id' => 'required|exists:orders,id',
            'driver_id' => 'nullable|exists:users,id',
            'driver_name' => 'nullable|string|max:255',
            'driver_phone' => 'nullable|string|max:255',
            'delivery_notes' => 'nullable|string',
        ]);

        $order = Order::findOrFail($request->order_id);

        if (!$this->orderBelongsToUser($order, Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $existing = $order->deliveries()
            ->whereIn('status', ['pending', 'assigned', 'accepted', 'received'])
            ->orderBy('created_at')
            ->first();

        if ($existing && $existing->status !== 'pending') {
            return response()->json(['message' => 'يوجد توصيلة نشطة لهذا الطلب بالفعل'], 422);
        }

        if ($existing) {
            $hasDriver = $request->filled('driver_id');
            $existing->update([
                'driver_id' => $hasDriver ? $request->driver_id : $existing->driver_id,
                'driver_name' => $request->driver_name ?: $existing->driver_name,
                'driver_phone' => $request->driver_phone ?: $existing->driver_phone,
                'delivery_notes' => $request->delivery_notes ?: $existing->delivery_notes,
                'status' => $hasDriver ? 'assigned' : $existing->status,
                'assigned_at' => $hasDriver ? now() : $existing->assigned_at,
            ]);
            if ($hasDriver) {
                $driver = User::find($request->driver_id);
                if ($driver) {
                    $existing->update(['driver_name' => $driver->name]);
                }
                $this->notifyAssigned($existing);
            }
            $order->update(['status' => 'accepted']);
            return response()->json($existing->load(['order', 'driver']), 200);
        }

        $delivery = Delivery::create([
            'order_id' => $request->order_id,
            'driver_id' => $request->filled('driver_id') ? $request->driver_id : null,
            'driver_name' => $request->driver_name,
            'driver_phone' => $request->driver_phone,
            'status' => $request->filled('driver_id') ? 'assigned' : 'pending',
            'assigned_at' => $request->filled('driver_id') ? now() : null,
            'delivery_notes' => $request->delivery_notes,
        ]);

        if ($request->filled('driver_id')) {
            $driver = User::find($request->driver_id);
            if ($driver) {
                $delivery->update(['driver_name' => $driver->name]);
            }
            $this->notifyAssigned($delivery);
        }

        $order = Order::find($request->order_id);
        $order->update(['status' => 'accepted']);

        return response()->json($delivery->load(['order', 'driver']), 201);
    }

    public function update(Request $request, $deliveryId)
    {
        $delivery = Delivery::findOrFail($deliveryId);

        if (!$this->orderBelongsToUser($delivery->order, Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        if ($request->driver_id === '') {
            $request->merge(['driver_id' => null]);
        }

        $request->validate([
            'driver_id' => 'nullable|exists:users,id',
            'driver_name' => 'nullable|string|max:255',
            'driver_phone' => 'nullable|string|max:255',
            'status' => 'nullable|string',
            'delivery_notes' => 'nullable|string',
        ]);

        $data = $request->only(['driver_id', 'driver_name', 'driver_phone', 'status', 'delivery_notes']);
        
        if ($request->driver_id && !$delivery->assigned_at) {
            $data['assigned_at'] = now();
            $driver = User::find($request->driver_id);
            if ($driver) {
                $data['driver_name'] = $driver->name;
            }
        }

        $delivery->update($data);
        return response()->json($delivery->load(['order', 'driver']));
    }

    public function markAsDelivered($deliveryId)
    {
        $delivery = Delivery::with('order')->findOrFail($deliveryId);
        $this->ensureCaptainOwns($delivery);

        if (!in_array($delivery->status, ['accepted', 'received'], true)) {
            return response()->json(['message' => 'لا يمكن إتمام التوصيل قبل الموافقة والاستلام على التوصيلة.'], 422);
        }

        $delivery->update([
            'status' => 'delivered',
            'delivered_at' => now(),
        ]);

        $order = $delivery->order;
        $order->update(['status' => 'completed']);

        $this->notifyDelivered($delivery);

        return response()->json([
            'success' => true,
            'message' => 'Delivery marked as completed successfully',
            'delivery' => $delivery->load(['order', 'driver'])
        ]);
    }

    public function accept($deliveryId)
    {
        $delivery = Delivery::with('order')->findOrFail($deliveryId);
        $this->ensureCaptainOwns($delivery);

        if ($delivery->status !== 'assigned') {
            return response()->json(['message' => 'التوصيلة ليست بانتظار موافقتك.'], 422);
        }

        $delivery->update([
            'status' => 'accepted',
            'accepted_at' => now(),
        ]);

        $this->notifyAccepted($delivery);

        return response()->json(['success' => true, 'delivery' => $delivery->load(['order', 'driver'])]);
    }

    public function decline($deliveryId)
    {
        $delivery = Delivery::with('order')->findOrFail($deliveryId);
        $user = Auth::user();
        $this->ensureCaptainOwns($delivery);

        if ($delivery->status !== 'assigned') {
            return response()->json(['message' => 'التوصيلة ليست بانتظار موافقتك.'], 422);
        }

        $captainName = $user->name;
        $order = $delivery->order;
        $orderId = $order->id;

        $delivery->update([
            'status' => 'declined',
            'driver_id' => null,
            'driver_name' => null,
            'driver_phone' => null,
            'assigned_at' => null,
        ]);

        $this->notifyParty($order->drug_store_id, 'delivery_declined', 'رفض المندوب التوصيلة', "رفض المندوب \"{$captainName}\" توصيلة الطلب #{$orderId} — أعد التعيين لمندوب آخر.", '/delivery');
        $this->notifyParty($order->pharmacy_id, 'delivery_declined', 'تأخير في التوصيل', "رفض المندوب توصيلة طلبك #{$orderId} — سيتم تعيين مندوب آخر قريباً.", '/marketplace');

        return response()->json(['success' => true, 'delivery' => $delivery->load(['order', 'driver'])]);
    }

    public function receive($deliveryId)
    {
        $delivery = Delivery::with('order')->findOrFail($deliveryId);
        $this->ensureCaptainOwns($delivery);

        if ($delivery->status !== 'accepted') {
            return response()->json(['message' => 'يجب الموافقة على التوصيلة قبل تسجيل الاستلام.'], 422);
        }

        $delivery->update([
            'status' => 'received',
            'received_at' => now(),
        ]);

        $this->notifyReceived($delivery);

        return response()->json(['success' => true, 'delivery' => $delivery->load(['order', 'driver'])]);
    }

    public function updateLocation(Request $request, $deliveryId)
    {
        $request->validate([
            'lat' => 'required|numeric',
            'lng' => 'required|numeric',
        ]);

        $delivery = Delivery::findOrFail($deliveryId);
        $this->ensureCaptainOwns($delivery);

        // بث الموقع للصيدلية يبدأ فقط من لحظة استلام المندوب للطلب ويستمر أثناء التوصيل
        if ($delivery->status !== 'received') {
            return response()->json(['message' => 'بث الموقع يبدأ فقط بعد استلام المندوب للطلب.'], 422);
        }

        $delivery->update([
            'location_lat' => $request->input('lat'),
            'location_lng' => $request->input('lng'),
            'location_updated_at' => now(),
        ]);

        return response()->json(['success' => true, 'delivery' => $delivery]);
    }

    public function deliveryTracking($orderId)
    {
        $order = Order::findOrFail($orderId);
        $user = Auth::user();

        if ($user->role !== 'admin' && !in_array($user->id, [$order->pharmacy_id, $order->cashier_id], true)) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $delivery = $order->delivery;
        if (!$delivery) {
            return response()->json(['tracking' => false, 'status' => 'none']);
        }

        // البث الحي للصيدلية يبدأ من "استلام المندوب" ويتوقف نهائياً بعد التسليم
        $visible = $delivery->status === 'received';

        return response()->json([
            'tracking' => $visible,
            'status' => $delivery->status,
            'received_at' => $delivery->received_at,
            'delivered_at' => $delivery->delivered_at,
            'location_lat' => $visible ? $delivery->location_lat : null,
            'location_lng' => $visible ? $delivery->location_lng : null,
            'location_updated_at' => $visible ? $delivery->location_updated_at : null,
            'driver_name' => $delivery->driver_name,
            'driver_phone' => $delivery->driver_phone,
        ]);
    }

    public function assignDriver(Request $request, $deliveryId)
    {
        $request->validate([
            'driver_id' => 'required|exists:users,id',
        ]);

        $delivery = Delivery::findOrFail($deliveryId);

        if (!$this->orderBelongsToUser($delivery->order, Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $driver = User::find($request->driver_id);
        $driverUser = Auth::user();

        if ($driverUser->role === 'drug_store' && $driver && $driver->parent_id !== null && $driver->parent_id !== $driverUser->id) {
            return response()->json(['message' => 'المندوب المحدد غير تابع لمخزنك.'], 422);
        }
        
        $delivery->update([
            'driver_id' => $request->driver_id,
            'driver_name' => $driver->name,
            'status' => 'assigned',
            'assigned_at' => now(),
        ]);
        
        $order = $delivery->order;
        $order->update(['status' => 'accepted']);

        $this->notifyAssigned($delivery);

        return response()->json(['success' => true, 'delivery' => $delivery->load(['order', 'driver'])]);
    }

    public function destroy($deliveryId)
    {
        $delivery = Delivery::findOrFail($deliveryId);

        if (!$this->orderBelongsToUser($delivery->order, Auth::user())) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $delivery->delete();
        return response()->json(['message' => 'Delivery deleted successfully']);
    }
}
