<?php

namespace App\Http\Controllers;

use App\Models\Client;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ClientController extends Controller
{
    public function index()
    {
        $clients = Client::where('user_id', Auth::id())->latest()->get();
        return response()->json($clients);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string',
            'email' => 'nullable|email',
            'phone' => 'nullable|string',
            'credit_limit' => 'nullable|numeric|min:0',
            'current_debt' => 'nullable|numeric|min:0',
            'balance_due' => 'nullable|numeric|min:0',
            'tier' => 'nullable|in:Normal,Silver,Gold,VIP',
            'notes' => 'nullable|string',
        ]);

        $client = Client::create([
            'user_id' => Auth::id(),
            'name' => $validated['name'],
            'email' => $validated['email'] ?? null,
            'phone' => $validated['phone'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'credit_limit' => $validated['credit_limit'] ?? 10000,
            'current_debt' => 0,
            'balance_due' => 0,
            'tier' => $validated['tier'] ?? 'Normal',
        ]);

        return response()->json($client, 201);
    }

    public function update(Request $request, $id)
    {
        $client = Client::findOrFail($id);

        if ($client->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'name' => 'nullable|string',
            'email' => 'nullable|email',
            'phone' => 'nullable|string',
            'credit_limit' => 'nullable|numeric|min:0',
            'tier' => 'nullable|in:Normal,Silver,Gold,VIP',
            'notes' => 'nullable|string',
        ]);

        $client->update($validated);
        return response()->json($client);
    }

    public function destroy($id)
    {
        $client = Client::findOrFail($id);

        if ($client->user_id !== Auth::id()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $client->delete();
        return response()->json(['message' => 'Client deleted']);
    }
}
