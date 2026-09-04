<?php

use Illuminate\Support\Facades\Route;

// Keep a small JSON response for root API health checks
Route::get('/api', function () {
    return response()->json(['message' => 'API is running!']);
});

// Named route used by the auth middleware redirect for unauthenticated web-style requests
Route::get('/login', function () {
    return response()->json(['message' => 'Unauthenticated'], 401);
})->name('login');

// SPA fallback: serve the built frontend index.html for any non-API route
Route::get('/{any}', function () {
    $index = public_path('index.html');
    if (file_exists($index)) {
        return file_get_contents($index);
    }
    return response()->json(['message' => 'Frontend not built'], 404);
})->where('any', '.*');
