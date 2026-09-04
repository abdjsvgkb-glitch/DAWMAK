<?php

namespace App\Http\Controllers;

use App\Models\Task;
use App\Models\OrderEvent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class WorkerController extends Controller
{
    public function getTasks()
    {
        if (Auth::user()->role !== 'worker') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $tasks = Task::with('admin')
            ->where('worker_id', Auth::id())
            ->latest()
            ->get();

        return response()->json($tasks);
    }

    public function completeTask(int $id)
    {
        if (Auth::user()->role !== 'worker') {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $task = Task::findOrFail($id);
        if ($task->worker_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        if ($task->status === 'completed') {
            return response()->json(['message' => 'المهمة مكتملة بالفعل.'], 400);
        }

        $task->update([
            'status' => 'completed',
        ]);

        OrderEvent::create([
            'task_id' => $task->id,
            'user_id' => Auth::id(),
            'event_type' => 'worker_completed_task',
            'note' => 'العامل أكمل المهمة: ' . $task->title,
        ]);

        return response()->json($task);
    }
}
