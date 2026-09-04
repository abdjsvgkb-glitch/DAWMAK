<?php

namespace App\Http\Controllers;

use App\Models\Preparer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class PreparerController extends Controller
{
    public function index()
    {
        $preparers = Preparer::where('user_id', Auth::id())->get();
        return response()->json($preparers);
    }

    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'nullable|string|max:20',
        ]);

        $preparer = Preparer::create([
            'user_id' => Auth::id(),
            'name' => $request->name,
            'phone' => $request->phone,
        ]);

        return response()->json($preparer, 201);
    }

    public function update(Request $request, $id)
    {
        $preparer = Preparer::where('user_id', Auth::id())->findOrFail($id);

        $request->validate([
            'name' => 'string|max:255',
            'phone' => 'nullable|string|max:20',
        ]);

        $preparer->update($request->only(['name', 'phone']));

        return response()->json($preparer);
    }

    public function destroy($id)
    {
        $preparer = Preparer::where('user_id', Auth::id())->findOrFail($id);
        $preparer->delete();
        return response()->json(['message' => 'Preparer deleted successfully']);
    }
}