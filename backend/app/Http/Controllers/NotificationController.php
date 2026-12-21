<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class NotificationController extends Controller
{
    public function index()
    {
        $notifications = Auth::user()->notifications()->orderBy('created_at', 'desc')->limit(100)->get();
        return response()->json($notifications->map(function ($n) {
            $data = $n->data;
            return [
                'id' => $n->id,
                'type' => $data['type'] ?? 'info',
                'title' => $data['title'] ?? '',
                'message' => $data['message'] ?? '',
                'link' => $data['link'] ?? null,
                'read_at' => $n->read_at,
                'is_read' => $n->read_at !== null,
                'created_at' => $n->created_at,
            ];
        }));
    }

    public function unreadCount()
    {
        $count = Auth::user()->unreadNotifications()->count();
        return response()->json(['count' => $count]);
    }

    public function markRead($id)
    {
        $notification = Auth::user()->notifications()->findOrFail($id);
        $notification->markAsRead();
        return response()->json(['success' => true]);
    }

    public function markAllRead()
    {
        Auth::user()->unreadNotifications->markAsRead();
        return response()->json(['success' => true]);
    }

    public function destroy($id)
    {
        $notification = Auth::user()->notifications()->findOrFail($id);
        $notification->delete();
        return response()->json(['success' => true]);
    }
}
