<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default payment provider
    |--------------------------------------------------------------------------
    | The active gateway used for online checkout. Currently ZainCash (Iraq).
    | Keep storage log level for the simulated/sandbox provider.
    */
    'provider' => env('PAYMENT_PROVIDER', 'zaincash'),

    'currency' => env('PAYMENT_CURRENCY', 'IQD'),

    /*
    |--------------------------------------------------------------------------
    | Frontend base URL (the DAWMAK SPA)
    |--------------------------------------------------------------------------
    | Used to send the customer's browser back into the SPA's payment result /
    | simulation pages. The customer must NEVER be parked on the backend.
    */
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5174'),

    /*
    |--------------------------------------------------------------------------
    | Provider credentials
    |--------------------------------------------------------------------------
    | ZainCash merchant credentials. The "environment" flag selects between the
    | production gateway and the sandbox/demo endpoint.
    */
    'zaincash' => [
        'merchant_id' => env('ZAINCASH_MERCHANT_ID', ''),
        'merchant_secret' => env('ZAINCASH_MERCHANT_SECRET', ''),
        'environment' => env('ZAINCASH_ENV', 'sandbox'),
        'endpoint' => env('ZAINCASH_ENDPOINT'),
        'success_url' => env('ZAINCASH_SUCCESS_URL'),
        'fail_url' => env('ZAINCASH_FAIL_URL'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Simulated provider
    |--------------------------------------------------------------------------
    | Used ONLY for local/development/sandbox so the full checkout -> callback
    | -> verify lifecycle can be exercised without a live gateway.
    |
    | SECURITY: simulation is DISABLED by default. To enable it you must
    | BOTH set PAYMENT_SIMULATE=true AND run with APP_ENV in
    | (local|testing|development). In any production environment the simulate
    | path is completely disabled and can NEVER activate a subscription.
    */
    'simulate' => [
        'enabled' => (bool) env('PAYMENT_SIMULATE', false),
        /*
        |--------------------------------------------------------------------------
        | Return target for a completed simulated payment.
        |--------------------------------------------------------------------------
        | When the simulated/sandbox provider finishes, the browser should return
        | to the SPA (e.g. the Vite dev server on :5174), NOT to the backend's
        | own root, where the built frontend may not be deployed. In practice the
        | frontend's Origin/Referer is preferred; this is a safe fallback.
        */
        'return_url' => env('FRONTEND_URL', 'http://localhost:5174'),
    ],
];
