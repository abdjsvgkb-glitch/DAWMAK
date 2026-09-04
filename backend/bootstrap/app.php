<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->alias([
            'pharmacy.role' => \App\Http\Middleware\EnsurePharmacyRole::class,
            'subscription.active' => \App\Http\Middleware\EnsureSubscriptionActive::class,
            'user.active' => \App\Http\Middleware\EnsureUserActive::class,
            'admin.role' => \App\Http\Middleware\EnsureAdminRole::class,
            'super.admin' => \App\Http\Middleware\EnsureSuperAdmin::class,
            'super.only' => \App\Http\Middleware\EnsureOnlySuperAdmin::class,
            'check.subscription' => \App\Http\Middleware\CheckSubscription::class,
            'limit' => \App\Http\Middleware\EnforcePlanLimit::class,
            'feature' => \App\Http\Middleware\EnsureFeatureEnabled::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
