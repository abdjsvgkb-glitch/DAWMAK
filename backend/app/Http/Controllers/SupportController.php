<?php

namespace App\Http\Controllers;

use App\Models\SupportMessage;
use App\Models\User;
use App\Notifications\AppNotification;
use App\Services\AdminEventService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class SupportController extends Controller
{
    public function index()
    {
        $messages = SupportMessage::where('user_id', Auth::id())
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($messages);
    }

    public function store(Request $request)
    {
        $request->validate([
            'subject' => 'required|string|max:255',
            'message' => 'required|string|max:5000',
        ]);

        $message = SupportMessage::create([
            'user_id' => Auth::id(),
            'subject' => $request->subject,
            'message' => $request->message,
            'status' => 'open',
        ]);

        $customer = Auth::user();
        $admins = User::whereIn('role', ['super_admin', 'admin', 'support_admin'])->get();
        foreach ($admins as $admin) {
            $admin->notify(new AppNotification(
                'support_request',
                'رسالة دعم جديدة',
                $customer->name . ' أرسل رسالة دعم: ' . $message->subject,
                '/admin/support',
            ));
        }

        app(AdminEventService::class)->record(
            'support.requested',
            'رسالة دعم جديدة',
            $customer->name . ' أرسل رسالة دعم: ' . $message->subject,
            $customer,
            ['support_message_id' => $message->id],
            '/admin/support',
            'support.requested:' . $message->id,
        );

        return response()->json($message, 201);
    }
}
