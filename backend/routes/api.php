<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\OtpController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\ProductController;
use App\Http\Controllers\ImageOrderController;
use App\Http\Controllers\SmartScanController;
use App\Http\Controllers\PosController;
use App\Http\Controllers\MarketplaceListingController;
use App\Http\Controllers\ClientController;
use App\Http\Controllers\DebtController;
use App\Http\Controllers\DeliveryController;
use App\Http\Controllers\VendorController;
use App\Http\Controllers\PreparerController;
use App\Http\Controllers\ImportController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\AiController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\SupplierController;
use App\Http\Controllers\WorkerController;
use App\Http\Controllers\WarehouseController;
use App\Http\Controllers\WarehouseStockController;
use App\Http\Controllers\BranchController;
use App\Http\Controllers\BonusController;
use App\Http\Controllers\WarrantyController;
use App\Http\Controllers\ProductReturnController;
use App\Http\Controllers\PharmacyInventoryController;
use App\Http\Controllers\PharmacyPosController;
use App\Http\Controllers\PharmacyReportsController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\SubscriptionController;
use App\Http\Controllers\RatingController;
use App\Http\Controllers\SupportController;
use App\Http\Controllers\LocationController;
use App\Http\Controllers\UpgradeRequestController;
use App\Http\Controllers\PharmacyDashboardController;
use App\Http\Controllers\DrugMasterController;
use App\Http\Controllers\ProductUnitController;
use App\Http\Controllers\AdminPortalController;
use App\Http\Controllers\PaymentController;
use Illuminate\Support\Facades\Route;

Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:50,1440');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1');
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:10,1');
Route::get('/auth/verify-phone/status', [OtpController::class, 'status']);
Route::post('/auth/verify-phone/request', [OtpController::class, 'requestCode'])->middleware('throttle:20,1');
Route::post('/auth/verify-phone/confirm', [OtpController::class, 'confirmCode'])->middleware('throttle:20,1');

// Payment provider webhook/callback — PUBLIC (the gateway calls us, no auth).
// Status is always re-verified server-side against the provider.
Route::match(['post', 'get'], '/payment/callback/{id}', [PaymentController::class, 'providerCallback']);
Route::get('/payment/simulate/{id}', [PaymentController::class, 'simulateConfirm']);
// Frontend return — the gateway sends the customer's browser here; we verify
// server-side then 302 back into the DAWMAK SPA result page.
Route::match(['post', 'get'], '/payment/return/{id}', [PaymentController::class, 'returnToApp']);

Route::middleware(['auth:sanctum', 'user.active'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/user/profile', [AuthController::class, 'profile']);
    Route::put('/user/update-store', [AuthController::class, 'updateStore']);
    Route::post('/store/upgrade-to-pharmacy', [AuthController::class, 'upgradeToPharmacy']);

    // Upgrade request system
    Route::get('/store/upgrade-request', [UpgradeRequestController::class, 'myPending']);
    Route::get('/store/upgrade-request/self', [UpgradeRequestController::class, 'mySelfRequest']);
    Route::post('/store/upgrade-request/self', [UpgradeRequestController::class, 'selfRequest']);
    Route::post('/store/upgrade-request/{id}/accept', [UpgradeRequestController::class, 'accept']);
    Route::post('/store/upgrade-request/{id}/decline', [UpgradeRequestController::class, 'decline']);

    Route::get('/subscription/plans', [SubscriptionController::class, 'plans']);
    Route::get('/subscription/my', [SubscriptionController::class, 'my']);
    Route::post('/subscription/activate', [SubscriptionController::class, 'activate'])->middleware('throttle:10,1');

    Route::post('/payment/checkout', [PaymentController::class, 'createCheckout']);
    Route::post('/payment/manual', [PaymentController::class, 'manualRequest']);
    Route::get('/payment/status/{id}', [PaymentController::class, 'status']);

    Route::get('/settings/upgrade', [SettingsController::class, 'getUpgradeSettings']);
    Route::post('/settings/upgrade', [SettingsController::class, 'updateUpgradeSettings']);

    Route::post('/ai/chat', [AiController::class, 'chat'])->middleware('feature:ai_assistant');

    Route::middleware('admin.role')->group(function () {
        Route::get('/admin/control/users', [SubscriptionController::class, 'users']);
        Route::post('/admin/control/users/{id}/toggle-suspend', [SubscriptionController::class, 'toggleSuspend']);
        Route::post('/admin/control/users/{id}/subscription', [SubscriptionController::class, 'setSubscription']);
        Route::post('/admin/control/activation-codes', [SubscriptionController::class, 'generateCodes']);
        Route::get('/admin/control/activation-codes', [SubscriptionController::class, 'codes']);
        Route::delete('/admin/control/activation-codes/{id}', [SubscriptionController::class, 'deleteCode']);
        Route::post('/admin/plans', [SubscriptionController::class, 'createPlan']);
        Route::put('/admin/plans/{id}', [SubscriptionController::class, 'updatePlan']);
        Route::delete('/admin/plans/{id}', [SubscriptionController::class, 'deletePlan']);

        Route::get('/admin/pharmacies', [AdminController::class, 'getPharmacies']);
        Route::get('/admin/pharmacies/stats', [AdminController::class, 'getPharmacyStats']);
        Route::get('/admin/drug-stores', [AdminController::class, 'getDrugStores']);
        Route::get('/admin/drug-stores/stats', [AdminController::class, 'getDrugStoreStats']);
        Route::get('/admin/drug-stores/{id}/accounts', [AdminController::class, 'getDrugStoreAccounts']);
        Route::post('/admin/subscriptions/{id}/cancel', [AdminController::class, 'cancelSubscription']);
        Route::post('/admin/subscriptions/{id}/reactivate', [AdminController::class, 'reactivateSubscription']);
        Route::post('/admin/subscriptions/{id}/change-plan', [AdminController::class, 'changePlan']);

        Route::get('/admin/stats', [AdminController::class, 'getStats']);
        Route::get('/admin/orders', [AdminController::class, 'getAllOrders']);
        Route::get('/admin/products', [AdminController::class, 'getAllProducts']);
        Route::get('/admin/clients', [AdminController::class, 'getAllClients']);
        Route::get('/admin/deliveries', [AdminController::class, 'getAllDeliveries']);
        Route::get('/admin/ratings', [AdminController::class, 'getAllRatings']);
        Route::get('/admin/support', [AdminController::class, 'getAllSupport']);
        Route::post('/admin/support/{id}/reply', [AdminController::class, 'replySupport']);
        Route::get('/admin/upgrade-requests', [AdminController::class, 'getAllUpgradeRequests']);
        Route::get('/admin/stores', [AdminController::class, 'getStores']);
        Route::post('/admin/users/{id}/toggle-suspend', [AdminController::class, 'toggleSuspend']);
    });

    // Support and notification access stay available even when a plan expires.
    Route::middleware('staff.owner')->group(function () {
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::get('/notifications/unread-count', [NotificationController::class, 'unreadCount']);
        Route::post('/notifications/mark-all-read', [NotificationController::class, 'markAllRead']);
        Route::patch('/notifications/{id}/read', [NotificationController::class, 'markRead']);
        Route::delete('/notifications/{id}', [NotificationController::class, 'destroy']);
        Route::get('/support/messages', [SupportController::class, 'index']);
        Route::post('/support/messages', [SupportController::class, 'store']);
    });

    Route::middleware(['staff.owner', 'subscription.active'])->group(function () {
        Route::post('/import/parse', [ImportController::class, 'parse']);
        Route::post('/import/execute', [ImportController::class, 'execute'])->middleware('limit:products');
    
        Route::get('/settings/usd-rate', [SettingsController::class, 'getUsdRate']);
        Route::post('/settings/usd-rate', [SettingsController::class, 'setUsdRate']);
    
    Route::get('/suppliers', [AdminController::class, 'getSuppliers']);
    
    Route::get('/products', [ProductController::class, 'index']);
    Route::get('/products/expiring-soon', [ProductController::class, 'getExpiringSoon']);
    Route::post('/products', [ProductController::class, 'store'])->middleware('limit:products');
    Route::get('/products/by-barcode/{barcode}', [ProductController::class, 'getByBarcode']);
    Route::put('/products/{id}', [ProductController::class, 'update']);
    Route::delete('/products/{id}', [ProductController::class, 'destroy']);
    
    Route::get('/products/{productId}/batches', [ProductController::class, 'getBatches']);
    Route::post('/products/{productId}/batches', [ProductController::class, 'addBatch']);
    Route::put('/batches/{batchId}', [ProductController::class, 'updateBatch']);
    Route::delete('/batches/{batchId}', [ProductController::class, 'deleteBatch']);

    // Drug Master Database
    Route::middleware('feature:drug_master')->group(function () {
        Route::get('/drug-masters/search', [DrugMasterController::class, 'search']);
        Route::get('/drug-masters/duplicates', [DrugMasterController::class, 'detectDuplicates']);
        Route::get('/drug-masters', [DrugMasterController::class, 'index']);
        Route::get('/drug-masters/{id}', [DrugMasterController::class, 'show']);
        Route::post('/drug-masters', [DrugMasterController::class, 'store']);
        Route::put('/drug-masters/{id}', [DrugMasterController::class, 'update']);
        Route::patch('/drug-masters/{id}/active', [DrugMasterController::class, 'setActive']);
        Route::delete('/drug-masters/{id}', [DrugMasterController::class, 'destroy']);
        Route::post('/drug-masters/{masterId}/link', [DrugMasterController::class, 'link']);
    });

    // Product Units (Multiple Units)
    Route::get('/products/{productId}/units', [ProductUnitController::class, 'index']);
    Route::post('/products/{productId}/units', [ProductUnitController::class, 'store']);
    Route::put('/products/{productId}/units/{unitId}', [ProductUnitController::class, 'update']);
    Route::delete('/products/{productId}/units/{unitId}', [ProductUnitController::class, 'destroy']);

    Route::get('/orders', [OrderController::class, 'index']);
    Route::post('/orders', [OrderController::class, 'store']);
    Route::put('/orders/{id}', [OrderController::class, 'updateOrder']);
    Route::post('/orders/{id}/return', [OrderController::class, 'returnOrder']);
    
    Route::post('/image-order/upload', [ImageOrderController::class, 'uploadAndExtract'])->middleware('feature:ocr');
    Route::post('/ocr', [ImageOrderController::class, 'ocr'])->middleware('feature:ocr');
    Route::post('/smart-scan', [ImageOrderController::class, 'smartScan'])->middleware('feature:ocr');

    Route::get('/ratings', [RatingController::class, 'index']);
    Route::post('/ratings', [RatingController::class, 'store']);
    Route::get('/ratings/drug-store/{drugStoreId}', [RatingController::class, 'forDrugStore']);

    Route::post('/supplier/update-location', [LocationController::class, 'updateLocation']);
    Route::get('/suppliers/locations', [LocationController::class, 'locations']);
    
    Route::post('/pos/scan', [PosController::class, 'scanBarcode']);
    
    Route::get('/marketplace/listings', [MarketplaceListingController::class, 'index'])->middleware('feature:marketplace');
    Route::get('/marketplace/my-listings', [MarketplaceListingController::class, 'myListings'])->middleware('feature:marketplace');
    Route::get('/marketplace/offers', [MarketplaceListingController::class, 'offers'])->middleware('feature:marketplace');
    Route::post('/marketplace', [MarketplaceListingController::class, 'store'])->middleware('feature:marketplace');
    Route::put('/marketplace/{id}', [MarketplaceListingController::class, 'update'])->middleware('feature:marketplace');
    Route::delete('/marketplace/{id}', [MarketplaceListingController::class, 'destroy'])->middleware('feature:marketplace');
    
    Route::get('/clients', [ClientController::class, 'index']);
    Route::post('/clients', [ClientController::class, 'store']);
    Route::put('/clients/{id}', [ClientController::class, 'update']);
    Route::delete('/clients/{id}', [ClientController::class, 'destroy']);

    Route::middleware('feature:debt_management')->group(function () {
        Route::get('/debts', [DebtController::class, 'index']);
        Route::post('/debts', [DebtController::class, 'store']);
        Route::put('/debts/{id}', [DebtController::class, 'update']);
        Route::delete('/debts/{id}', [DebtController::class, 'destroy']);
        Route::get('/debts/orders', [DebtController::class, 'orderDebts']);
        Route::post('/debts/orders/{orderId}/pay', [DebtController::class, 'payOrderDebt']);
    });
    
    Route::get('/forecasting/critical-shortages', [ProductController::class, 'getCriticalShortages']);
    
    Route::middleware('feature:deliveries')->group(function () {
        Route::get('/deliveries', [DeliveryController::class, 'index']);
        Route::get('/deliveries/my-deliveries', [DeliveryController::class, 'getMyDeliveries']);
        Route::get('/deliveries/captains', [DeliveryController::class, 'getCaptains']);
        Route::post('/deliveries', [DeliveryController::class, 'store']);
        Route::put('/deliveries/{deliveryId}', [DeliveryController::class, 'update']);
        Route::delete('/deliveries/{deliveryId}', [DeliveryController::class, 'destroy']);
        Route::post('/deliveries/{deliveryId}/mark-delivered', [DeliveryController::class, 'markAsDelivered']);
        Route::post('/deliveries/{deliveryId}/update-location', [DeliveryController::class, 'updateLocation']);
        Route::post('/deliveries/{deliveryId}/assign-driver', [DeliveryController::class, 'assignDriver']);
        Route::post('/deliveries/{deliveryId}/accept', [DeliveryController::class, 'accept']);
        Route::post('/deliveries/{deliveryId}/decline', [DeliveryController::class, 'decline']);
        Route::post('/deliveries/{deliveryId}/receive', [DeliveryController::class, 'receive']);
        Route::get('/orders/{orderId}/delivery-tracking', [DeliveryController::class, 'deliveryTracking']);
    });
    
    Route::get('/vendors', [VendorController::class, 'index']);
    Route::get('/vendors/{id}', [VendorController::class, 'show']);
    Route::get('/vendors/{id}/products', [VendorController::class, 'getProducts']);

    Route::get('/preparers', [PreparerController::class, 'index']);
    Route::post('/preparers', [PreparerController::class, 'store']);
    Route::put('/preparers/{id}', [PreparerController::class, 'update']);
    Route::delete('/preparers/{id}', [PreparerController::class, 'destroy']);

    Route::get('/warehouses', [WarehouseController::class, 'index']);
    Route::post('/warehouses', [WarehouseController::class, 'store'])->middleware('limit:warehouses');
    Route::put('/warehouses/{id}', [WarehouseController::class, 'update']);
    Route::delete('/warehouses/{id}', [WarehouseController::class, 'destroy']);

    // Warehouse stock management
    Route::get('/warehouses/stock/overview', [WarehouseStockController::class, 'overview']);
    // Static routes must be declared before the dynamic /warehouse-stock/{warehouseId}
    // route, otherwise Laravel matches "movements" against the parameter placeholder
    // and callers hit a TypeError / method-not-allowed.
    Route::get('/warehouse-stock/movements', [WarehouseStockController::class, 'movements']);
    Route::get('/warehouse-stock/{warehouseId}', [WarehouseStockController::class, 'byWarehouse']);
    Route::post('/warehouse-stock/{warehouseId}/receive', [WarehouseStockController::class, 'receive']);
    Route::post('/warehouse-stock/transfer', [WarehouseStockController::class, 'transfer']);

    // Branch management (branches are warehouses)
    Route::middleware('feature:branches')->group(function () {
        Route::get('/branches', [BranchController::class, 'index']);
        Route::get('/branches/summary', [BranchController::class, 'summary']);
        Route::post('/branches', [BranchController::class, 'store'])->middleware('limit:branches');
        Route::put('/branches/{id}', [BranchController::class, 'update']);
        Route::delete('/branches/{id}', [BranchController::class, 'destroy']);
        Route::get('/branches/{id}/stock', [BranchController::class, 'stock']);
        Route::post('/branches/{id}/set-main', [BranchController::class, 'setMain']);
    });

    // Bonus offers & history
    Route::middleware('feature:bonuses')->group(function () {
        Route::get('/bonus/offers', [BonusController::class, 'index']);
        Route::get('/bonus/products', [BonusController::class, 'products']);
        Route::get('/bonus/history', [BonusController::class, 'history']);
        Route::post('/bonus/offers', [BonusController::class, 'store']);
        Route::put('/bonus/offers/{id}', [BonusController::class, 'update']);
        Route::patch('/bonus/offers/{id}/toggle', [BonusController::class, 'toggle']);
        Route::patch('/bonus/offers/{id}/active', [BonusController::class, 'setActive']);
        Route::delete('/bonus/offers/{id}', [BonusController::class, 'destroy']);
    });

    Route::middleware('feature:warranty')->group(function () {
        Route::get('/warranties', [WarrantyController::class, 'index']);
        Route::post('/warranties', [WarrantyController::class, 'store']);
        Route::put('/warranties/{id}', [WarrantyController::class, 'update']);
        Route::delete('/warranties/{id}', [WarrantyController::class, 'destroy']);
    });

    Route::get('/returns', [ProductReturnController::class, 'index']);
    Route::post('/returns', [ProductReturnController::class, 'store']);
    Route::put('/returns/{id}', [ProductReturnController::class, 'update']);
    Route::delete('/returns/{id}', [ProductReturnController::class, 'destroy']);

    Route::middleware('feature:staff')->group(function () {
        Route::post('/admin/users', [AdminController::class, 'createUser'])->middleware('limit:users');
        Route::get('/admin/users', [AdminController::class, 'getUsers']);
        Route::put('/admin/users/{id}/permissions', [AdminController::class, 'setStaffPermissions']);
        Route::delete('/admin/users/{id}', [AdminController::class, 'deleteUser']);
        Route::post('/admin/users/upgrade-role', [AdminController::class, 'upgradeUserRole']);
        Route::post('/admin/tasks', [AdminController::class, 'assignTask']);
        Route::get('/admin/tasks', [AdminController::class, 'getTasks']);
    });

    Route::post('/admin/upgrade-requests', [UpgradeRequestController::class, 'send']);
    Route::post('/admin/upgrade-requests/{id}/approve', [UpgradeRequestController::class, 'adminApprove']);
    Route::post('/admin/upgrade-requests/{id}/cancel', [UpgradeRequestController::class, 'cancel']);

    Route::get('/supplier/orders', [SupplierController::class, 'getOrders']);
    Route::get('/supplier/stats', [SupplierController::class, 'stats']);
    Route::get('/supplier/team-suppliers', [SupplierController::class, 'teamSuppliers']);
    Route::patch('/supplier/orders/{id}/accept', [SupplierController::class, 'acceptOrder']);
    Route::patch('/supplier/orders/{id}/approve', [SupplierController::class, 'approveOrder']);
    Route::patch('/supplier/orders/{id}/reject', [SupplierController::class, 'rejectOrder']);
    Route::patch('/supplier/orders/{id}/start', [SupplierController::class, 'startOrder']);
    Route::patch('/supplier/orders/{id}/complete', [SupplierController::class, 'completeOrder']);
    Route::patch('/supplier/orders/{id}/return', [SupplierController::class, 'returnOrder']);
    Route::patch('/supplier/orders/{id}/note', [SupplierController::class, 'updateNote']);
    Route::patch('/supplier/order-items/{id}/toggle', [SupplierController::class, 'toggleOrderItem']);

    Route::get('/worker/tasks', [WorkerController::class, 'getTasks']);
    Route::patch('/worker/tasks/{id}/complete', [WorkerController::class, 'completeTask']);

    // Pharmacy Inventory & POS (pharmacy role only)
    Route::middleware('pharmacy.role')->group(function () {
        Route::get('/pharmacy/dashboard-summary', [PharmacyDashboardController::class, 'summary']);
        Route::get('/pharmacy/inventory', [PharmacyInventoryController::class, 'index']);
        Route::get('/pharmacy/inventory/stats', [PharmacyInventoryController::class, 'stats']);
        Route::get('/pharmacy/inventory/available-products', [PharmacyInventoryController::class, 'searchAllProducts']);
        Route::get('/pharmacy/inventory/{id}', [PharmacyInventoryController::class, 'show']);
        Route::put('/pharmacy/inventory/{id}', [PharmacyInventoryController::class, 'update']);
        Route::get('/pharmacy/inventory/{productId}/batches', [PharmacyInventoryController::class, 'batches']);
        Route::get('/pharmacy/search', [PharmacyInventoryController::class, 'quickSearch']);
        Route::post('/pharmacy/inventory/add', [PharmacyInventoryController::class, 'addToInventory']);
        Route::post('/pharmacy/inventory/add-from-image', [PharmacyInventoryController::class, 'addFromImage'])->middleware('feature:ocr')->middleware('limit:products');

        Route::middleware('feature:pos')->group(function () {
            Route::get('/pharmacy/pos/inventory', [PharmacyPosController::class, 'getInventory']);
            Route::get('/pharmacy/pos/search', [PharmacyPosController::class, 'search']);
            Route::get('/pharmacy/pos/barcode/{barcode}', [PharmacyPosController::class, 'searchByBarcode']);
            Route::post('/pharmacy/pos/checkout', [PharmacyPosController::class, 'checkout']);
            Route::put('/pharmacy/pos/threshold/{id}', [PharmacyPosController::class, 'updateThreshold']);
            Route::put('/pharmacy/pos/price/{id}', [PharmacyPosController::class, 'updatePrice']);
        });

        Route::middleware('feature:advanced_reports')->group(function () {
            Route::get('/pharmacy/reports/sales', [PharmacyReportsController::class, 'sales']);
            Route::get('/pharmacy/reports/inventory', [PharmacyReportsController::class, 'inventory']);
        });

    });

    // Smart Scan is available to both pharmacy and drug-store accounts.
    Route::middleware('smart-scan.role')->group(function () {
        Route::get('/pharmacy/smart-scan/barcode/{barcode}', [SmartScanController::class, 'identifyBarcode'])
            ->where('barcode', '[A-Za-z0-9._-]+');
        Route::post('/pharmacy/smart-scan/analyze', [SmartScanController::class, 'analyze'])->middleware('feature:ocr');
        Route::post('/pharmacy/smart-scan/{id}/draft', [SmartScanController::class, 'saveDraft'])->whereNumber('id')->middleware('feature:ocr');
        Route::post('/pharmacy/smart-scan/{id}/confirm', [SmartScanController::class, 'confirm'])->whereNumber('id')->middleware('feature:ocr');
        Route::post('/pharmacy/smart-scan/{id}/cancel', [SmartScanController::class, 'cancel'])->whereNumber('id');
        Route::get('/pharmacy/smart-scan/history', [SmartScanController::class, 'history']);
        Route::get('/pharmacy/smart-scan/{id}', [SmartScanController::class, 'show'])->whereNumber('id');
        Route::get('/pharmacy/smart-scan/{id}/sell-plan', [SmartScanController::class, 'sellPlan'])->whereNumber('id');
        Route::post('/pharmacy/smart-scan/{id}/sell', [SmartScanController::class, 'sell'])->whereNumber('id')->middleware('feature:ocr');
    });

    // ─── Super Admin Portal (Premium Dashboard) ────────────────────────────
    // Strictly enforced on the backend: admin.role admits admins/super/support,
    // while super.admin restricts sensitive actions to full admins.
    Route::middleware(['user.active', 'admin.role'])->group(function () {
        Route::get('/admin/me', [AdminPortalController::class, 'meInfo']);
        Route::get('/admin/dashboard', [AdminPortalController::class, 'dashboard']);

        // Users
        Route::get('/admin/manage/users', [AdminPortalController::class, 'users']);
        Route::get('/admin/manage/users/{id}', [AdminPortalController::class, 'userShow']);
        Route::get('/admin/manage/support', [AdminPortalController::class, 'supportMessages']);
        Route::post('/admin/manage/support/{id}/reply', [AdminPortalController::class, 'replySupportMessage'])->whereNumber('id');
        Route::middleware('super.admin')->group(function () {
            Route::post('/admin/manage/users/{id}/suspend', [AdminPortalController::class, 'userSuspend']);
            Route::post('/admin/manage/users/{id}/extend', [AdminPortalController::class, 'userExtend']);
            Route::post('/admin/manage/users/{id}/change-plan', [AdminPortalController::class, 'userChangePlan']);
            Route::post('/admin/manage/users/{id}/reset', [AdminPortalController::class, 'userReset']);

            // Subscriptions
            Route::get('/admin/manage/subscriptions', [AdminPortalController::class, 'subscriptions']);
            Route::post('/admin/manage/subscriptions/{id}/action', [AdminPortalController::class, 'subscriptionAction']);

            // Plans
            Route::get('/admin/manage/plans', [AdminPortalController::class, 'plans']);
            Route::post('/admin/manage/plans', [AdminPortalController::class, 'storePlan']);
            Route::put('/admin/manage/plans/{id}', [AdminPortalController::class, 'updatePlan']);
            Route::post('/admin/manage/plans/{id}/deactivate', [AdminPortalController::class, 'deactivatePlan']);
            Route::post('/admin/manage/plans/{id}/activate', [AdminPortalController::class, 'activatePlan']);

            // Payments
            Route::get('/admin/manage/payments', [AdminPortalController::class, 'payments']);
            Route::post('/admin/manage/payments', [AdminPortalController::class, 'storePayment']);
            Route::post('/admin/manage/payments/{id}/decision', [AdminPortalController::class, 'paymentDecision']);
            Route::post('/admin/manage/notifications', [AdminPortalController::class, 'sendNotification']);

            // Upgrade requests
            Route::get('/admin/manage/upgrade-requests', [AdminPortalController::class, 'upgradeRequests']);
            Route::post('/admin/manage/upgrade-requests/{id}/approve', [AdminPortalController::class, 'upgradeApprove']);
            Route::post('/admin/manage/upgrade-requests/{id}/reject', [AdminPortalController::class, 'upgradeReject']);

            // Impersonation
            Route::post('/admin/manage/impersonate/{id}', [AdminPortalController::class, 'impersonate']);
            Route::post('/admin/manage/impersonation/leave', [AdminPortalController::class, 'leaveImpersonation']);

            // Settings
            Route::get('/admin/settings', [AdminPortalController::class, 'getSettings']);
            Route::post('/admin/settings', [AdminPortalController::class, 'updateSettings']);
        });

        // ── Strict Super-Admin: admin account management ──
        // Only super_admin may reach these (see EnsureOnlySuperAdmin).
        Route::middleware('super.only')->group(function () {
            Route::get('/admin/manage/admins', [AdminPortalController::class, 'adminList']);
            Route::post('/admin/manage/admins', [AdminPortalController::class, 'adminStore']);
            Route::put('/admin/manage/admins/{id}/role', [AdminPortalController::class, 'adminUpdateRole']);
            Route::post('/admin/manage/admins/{id}/suspend', [AdminPortalController::class, 'adminToggleSuspend']);
            Route::delete('/admin/manage/admins/{id}', [AdminPortalController::class, 'adminDestroy']);
        });

        // Read-only for all admins (incl. support)
        Route::get('/admin/manage/audit-log', [AdminPortalController::class, 'auditLog'])->middleware('super.admin');
        Route::get('/admin/manage/notifications', [AdminPortalController::class, 'adminNotifications']);
    });
    });
});

Route::middleware(['auth:sanctum', 'user.active', 'staff.owner', 'subscription.active', 'pharmacy.role'])
    ->get('/pharmacy/alerts', function (\Illuminate\Http\Request $request) {
        $stock = \App\Models\PharmacyInventory::with('product')->where('pharmacy_id', $request->user()->id)->get();

        $expiring = $stock->filter(fn ($i) => $i->stock_quantity > 0 && $i->expiry_date && $i->expiry_date->lte(now()->addDays(90)))
            ->map(fn ($i) => ['name' => $i->product?->name, 'quantity' => $i->stock_quantity, 'expiry' => $i->expiry_date->format('Y-m-d')])
            ->sortBy('expiry')->values();

        $low = $stock->groupBy('product_id')->filter(fn ($g) => $g->sum('stock_quantity') <= 10)->map(function ($g) {
            $p = $g->first()->product;
            $alternatives = !$p?->scientific_name ? collect() : \App\Models\MarketplaceListing::with('product')
                ->where('quantity_for_sale', '>', 0)
                ->whereHas('product', fn ($q) => $q->where('scientific_name', $p->scientific_name))
                ->limit(5)->get()
                ->map(fn ($l) => ['name' => $l->product->name, 'price' => $l->marketplace_price]);

            return ['name' => $p?->name, 'quantity' => $g->sum('stock_quantity'), 'alternatives' => $alternatives];
        })->values();

        return response()->json(compact('expiring', 'low'));
    });
