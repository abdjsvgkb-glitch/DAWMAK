# التقرير 00 — خريطة التدقيق الشاملة (Phase 0 — فهم وجرد فقط، بلا أي تعديل)

- **المشروع**: DAWMAK — SaaS لإدارة الصيدليات والمذاخر (النسخة الزرقاء قيد العمل)
- **المسار**: `C:\Users\user\Downloads\New folder (4)\extracted\smart_pharmacy_fixed_v6`
- **التاريخ**: 2026-09-04
- **البيئة**: Backend Laravel 12 + SQLite + Sanctum (PHP 8.2.12، يعمل الآن على `http://127.0.0.1:8000`)، Frontend React + Vite (يعمل الآن على `http://localhost:5174`)، واجهة عربية RTL.
- **حالة Git**: **المشروع ليس مستودع Git إطلاقاً** — قاعدة «فرع Git منفصل لكل مرحلة + commit واضح» غير قابلة للتنفيذ حتى `git init`. سُجّلت كبند أول في قائمة المشاكل.
- **حالة الاختبارات**: 81 اختباراً ← **76 ناجح + 5 فاشل** (2 Errors + 3 Failures). التفاصيل في القسم 9.
- **البيئة الحالية** (`backend/.env`): `APP_ENV=local`، `APP_DEBUG=true`، `DB_CONNECTION=sqlite`، و**لا يوجد** `PAYMENT_SIMULATE` في `.env` (محاكاة الدفع مغلقة فعلياً ولو كان APP_ENV=local لأنها تتطلب العلم صراحة).

---

## 1) شجرة المشروع

```
smart_pharmacy_fixed_v6/
├─ backend/
│  ├─ app/
│  │  ├─ Http/Controllers/   ← 39 Controller (قائمة كاملة في القسم 2)
│  │  ├─ Http/Middleware/    ← EnsureUserActive, EnsureAdminRole, EnsureSuperAdmin,
│  │  │                         EnsureOnlySuperAdmin, EnsureSubscriptionActive,
│  │  │                         EnsurePharmacyRole, EnsureFeatureEnabled,
│  │  │                         EnforcePlanLimit, CheckSubscription
│  │  ├─ Models/             ← 33 Model (القسم 3)
│  │  ├─ Notifications/      ← AppNotification وغيرها
│  │  ├─ Observers/          ← المجلد موجود (مراجعة لاحقة)
│  │  ├─ Providers/          ← AppServiceProvider
│  │  ├─ Services/           ← AdminAuthorization, AuditLogger, BonusService,
│  │  │                         DemandForecastingService, OcrExtractionService,
│  │  │                         PharmacySmartReorderService, PlanLimits,
│  │  │                         SubscriptionService, Payments/ (PaymentProvider,
│  │  │                         PaymentProviderManager, ZainCashProvider)
│  │  └─ Support/            ← AppCache
│  ├─ bootstrap/app.php      ← Laravel 12: routing + middleware aliases
│  ├─ config/                ← features.php, payments.php, app.php وغيرها
│  ├─ database/
│  │  ├─ migrations/         ← 85 ملف (القسم 3)
│  │  ├─ seeders/            ← DatabaseSeeder, PlanSeeder, SettingsSeeder,
│  │  │                         AdminAccountsSeeder, AdminPortalBackfillSeeder,
│  │  │                         DrugMasterSeeder
│  │  └─ database.sqlite / testing.sqlite
│  ├─ routes/                ← api.php (393 سطراً) + web.php + console.php
│  └─ tests/Feature/         ← 11 ملف اختبار / 81 اختباراً
└─ frontend/
   ├─ src/App.jsx, main.jsx, ThemeContext.jsx, branding (DAWMAK بالعربية)
   └─ src/components/admin/  ← AdminLayout, AdminDashboard, AdminUsers,
                                 AdminUserDetails, AdminManagers, AdminSubscriptions,
                                 AdminPlansPage, AdminPayments, AdminUpgradeRequests,
                                 AdminAuditLog, AdminNotifications, AdminSettings,
                                 AdminUi, ImpersonationBanner, ToastContext وغيرها
```

---

## 2) Routes + Middleware — كل ملفات `routes/*.php`

كل منطق الـ API في `backend/routes/api.php` (web.php للـ root/health فقط). `bootstrap/app.php:8-13` يركّب API تحت `/api`.

**Aliases الـ Middleware** (`bootstrap/app.php:15-25`):
`pharmacy.role`→EnsurePharmacyRole | `subscription.active`→EnsureSubscriptionActive | `user.active`→EnsureUserActive | `admin.role`→EnsureAdminRole | `super.admin`→EnsureSuperAdmin | `super.only`→EnsureOnlySuperAdmin | `check.subscription`→CheckSubscription | `limit`→EnforcePlanLimit | `feature`→EnsureFeatureEnabled.

### عام (بدون auth) — api.php:42-51
| Endpoint | Middleware | Controller |
|---|---|---|
| `POST /register` ، `POST /login` | — | AuthController |
| `POST\|GET /payment/callback/{id}` | — (بوابة تشتغل؛ يُعاد التحقق server-side) | PaymentController::providerCallback |
| `GET /payment/simulate/{id}` | — (محمي داخلياً: simulationEnabled + verify) | PaymentController::simulateConfirm |
| `POST\|GET /payment/return/{id}` | — (تحقق server-side ثم redirect إلى الـ SPA) | PaymentController::returnToApp |

### المجموعة `auth:sanctum` + `user.active` — api.php:53-393
- Auth: `POST /logout`، `GET /user/profile`، `PUT /user/update-store`، `POST /store/upgrade-to-pharmacy`.
- Upgrade-requests (60-64): myPending، mySelfRequest، selfRequest، accept، decline.
- الاشتراك (66-68): `GET /subscription/plans`، `GET /subscription/my`، `POST /subscription/activate`.
- الدفع (70-72): `POST /payment/checkout`، `POST /payment/manual`، `GET /payment/status/{id}`.
- الإعدادات (74-75): `GET|POST /settings/upgrade` + (116-117) `GET|POST /settings/usd-rate`.
- `POST /ai/chat` + **`feature:ai_assistant`** (سطر 77).
- **مجموعة `admin.role`** (79-110): `GET /admin/control/users`، `POST .../toggle-suspend`، `POST .../subscription`، `POST|GET /admin/control/activation-codes` + `DELETE`، `POST|PUT|DELETE /admin/plans/{id}`، `/admin/pharmacies|drug-stores|stats|accounts`، `/admin/subscriptions/{id}/cancel|reactivate|change-plan`، `/admin/stats|orders|products|clients|deliveries|ratings|support|upgrade-requests|stores` + `toggle-suspend`.
- **مجموعة `subscription.active`** (112-330):
  - Import (113-114): `POST /import/parse`، `POST /import/execute` — **بدون `limit:products`** (ثغرة حدود محتملة، انظر القسمين 5 و9).
  - منتجات (127-137): `GET/POST /products` (**`limit:products`** على POST سطر 129)، by-barcode، batches CRUD، expiring-soon؛ (199) forecasting/critical-shortages.
  - drug-master (140-150): **`feature:drug_master`** group.
  - وحدات المنتجات (153-156) — بلا بوابات إضافية.
  - طلبات (158-161): `GET|POST /orders` (POST تحت `subscription.active` فقط — **لا feature ولا limit**) ، `PUT /orders/{id}`، `POST /orders/{id}/return`.
  - OCR (163-164): **`feature:ocr`** (uploadAndExtract، ocr).
  - Ratings/support/location/pos-scan (166-176) — بلا بوابات إضافية.
  - Marketplace (178-183): **`feature:marketplace`** ×6 (listings، my-listings، offers، store، update، destroy).
  - Clients CRUD (185-188) — بلا بوابة إضافية.
  - ديون (190-197): **`feature:debt_management`** group (index/store/update/destroy/orderDebts/payOrderDebt).
  - Deliveries (201-215): **`feature:deliveries`** group (index/my-deliveries/captains/store/update/destroy/mark-delivered/update-location/assign-driver/accept/decline/receive/delivery-tracking).
  - Vendors/Preparers (217-224) — بلا بوابة إضافية.
  - Warehouses (226-229): `POST /warehouses` + **`limit:warehouses`** (227).
  - Warehouse-stock (232-239).
  - Branches (242-250): **`feature:branches`** group + `POST /branches` + **`limit:branches`** (245).
  - Bonuses (253-262): **`feature:bonuses`** group.
  - Warranty (264-269): **`feature:warranty`** group.
  - Returns (271-274) — بلا بوابة إضافية.
  - Staff (276-283): **`feature:staff`** group + `POST /admin/users` + **`limit:users`** (277).
  - Upgrade-requests إدارية (285-287): send، adminApprove، cancel.
  - Supplier (289-299): `GET /supplier/orders|stats|team-suppliers` + `PATCH /supplier/orders/{id}/accept|approve|reject|start|complete|return|note` + `PATCH /supplier/order-items/{id}/toggle`.
  - Worker (301-302): `GET /worker/tasks`، `PATCH /worker/tasks/{id}/complete`.
  - **مجموعة `pharmacy.role`** (305-330): لوحة الصيدلية، المخزون، `POST /pharmacy/inventory/add-from-image` + **`feature:ocr`** (315)، **`feature:pos`** group (317-324: inventory/search/barcode/**checkout**/threshold/price)، **`feature:advanced_reports`** group (326-329).
- **بوابة Super Admin** (335-391): قراءة ضمن `admin.role`، حساسية ضمن `super.admin` (342-376: suspend/extend/change-plan/reset، subscriptions، plans CRUD + activate/deactivate، payments، upgrade-requests، **impersonation 370-371**، settings)، حرجة ضمن `super.only` (380-386: إدارة المشرفين)، للجميع `GET /admin/manage/audit-log` (389) + `GET /admin/manage/notifications` (390).

**ملاحظة**: alias `check.subscription` (CheckSubscription) **معرّف لكنه غير مطبّق على أي مسار** — كود ميت حالياً.

---

## 3) Models / العلاقات + Migrations

### 3.1 نماذج (`backend/app/Models/` ، 33 ملفاً)

| النموذج | علاقات/حقول رئيسية |
|---|---|
| User | `parent_id` (الموظف ← صاحب العمل)، `account_type`، `role`؛ علاقات: `products`، `marketplaceListings` (عبر `makhkhir_id`)، `pharmacyOrders`، `drugStoreOrders`، `supplierOrders`، `assignedTasks`، `subscriptions`، `payments` |
| Plan | أسعار شهرية/سنوية + أسعار مذخر (drug_store_*)؛ دوال تسعير: `monthlyPriceFor` / `yearlyPriceFor` (خصم 20% تلقائي `monthly*12*0.80`) / `priceFor` / `pricingOverview`؛ `normalizedFeatures()` / `hasFeature()` / `safeDeactivate()`؛ علاقات `subscriptions`، `activationCodes`، `payments` |
| Subscription | `user_id`، `plan_id`، `status`، `starts_at`/`ends_at`؛ علاقة `user`، `plan` |
| ActivationCode | أكواد التفعيل (سلسلة أرقام)؛ علاقة `plan` |
| UpgradeRequest | طلبات الترقية؛ `plan` + `status` (pending/approved/rejected…) |
| Payment | `user_id`, `plan_id`, `billing`, `amount`, `currency`, `method`, `provider`, `status`, `transaction_id`, `paid_at`؛ علاقات `user`، `plan` |
| AuditLog | سجل تدقيق كامل (actor، action، target…) |
| Order | `pharmacy_id`, `drug_store_id`, `supplier_id`, `cashier_id`, `client_id`, `status`, `payment_method`, `delivery_method`, `discount_percent`, `due_amount`؛ علاقات orderItems/pharmacy/drugStore/supplier/cashier/client/events/delivery |
| OrderItem | `is_bonus`، `listing_id`، `is_prepared`؛ علاقة product |
| OrderEvent | أحداث دورة حياة الطلب + `meta` |
| Product | `user_id` (المذخر/الصيدلية المالكة)، `barcode`, `quantity`, `expiry_date`, `min_stock_threshold`, `master_product_id`؛ علاقة inventories/batches |
| Client | `user_id` (المالك) + حقول ائتمان |
| Debt | `user_id` + `client_id` + `order_id` |
| InventoryBatch | `product_id`, `warehouse_id`, `batch_number`, `quantity`, `expiry_date` (أساس FEFO) |
| PharmacyInventory | `pharmacy_id`, `product_id`, `order_id`, `listing_id`, `warehouse_id`, `batch_number`, `expiry_date`, `stock_quantity`, `retail_price`/`cost_price`, `is_bonus_stock` |
| Warehouse | `user_id` (المالك) + `is_main`, `is_active` (فرع = مستودع) |
| StockMovement / StockTransfer / StockTransferItem | حركات/تحويلات المخزون |
| BonusOffer / BonusRedemption | عروض البونص وقسائمه |
| MarketplaceListing | `product_id`, `makhkhir_id`, `quantity_for_sale`, `discount_percent` |
| Delivery | ربط بطلب + سائق/كابتن |
| Task | مهام |
| Warranty / ProductReturn / Rating / SupportMessage / Setting / Preparer / DrugMasterProduct / ProductUnit | والبقية |

> لا أذكر علاقات كل نموذج تفصيلياً هنا لأن الأهم أمنياً (User/Plan/Order/Product/Debt/Client/Payment/PharmacyInventory) غُطّي أعلاه.

### 3.2 Migrations (`backend/database/migrations/` ، 85 ملفاً — ملخص بالتخصص)

- **الأساس (2014/2019/2024)**: users + personal_access_tokens، ثم جداول النواة (products, orders, order_items, inventory_batches, warehouses, clients, debts, warranties, returns, marketplace_listings, deliveries, preparers, reviews) بأسماء `2024_01_01_*`.
- **سلسلة يوليو 2026**: دور/مهام/مجهز (214503/214517/214518/214519)، settings (203617)، بونص (000001/000002/000003)، مخزون صيدلية (000002_pharmacy_inventories، 000004/000005/000006/000007/000008)، stock-movements (000003)، activation-codes + subscriptions + plans + suspended_at (01/02/03/04/05)، تقييمات ودعم (000007)، coords/location، ratings دعم الطلبات.
- **سلسلة أغسطس 2026**: deliveries timestamps، discount على listings، فهارس أداء، queues، upgrade-requests، phone للمستخدمين، أصناف warehouses (active/description, branch fields)، product units، drug-master (create + link)، bonus، stock-transfers، حالة approved للطلبات.
- **سلسلة سبتمبر 2026 (الأحدث — الاشتراك المتقدم)**: `2026_09_03_000001_add_admin_fields_to_plans`، `create_payments` (000002)، `create_audit_logs` (000003)، `add_last_login` (000004)، `add_gateway_fields_to_payments` (000005)، `update_plan_enum_in_upgrade_requests` (000006)، `add_account_type_to_users` (100001)، `add_drug_store_pricing_to_plans` (100002).

---

## 4) عزل المستأجر (Tenant Isolation)

**لا يوجد أي Global Scope على الإطلاق** (لا `GlobalScope`, `TenantScope`, ولا ScoutClass في `app/`). العزل **يدوي ومتفرّق عبر الفلترة داخل كل Controller** بنمط:
`Model::where('user_id', Auth::id())` أو `where('pharmacy_id', ...)` في أغلب الدوال، مع عدد من الحالات **الخارجة** (غير مفلترة):

### ثغرات IDOR مؤكدة (عبر مراجعة الكود + اختبارات cross-tenant قائمة)
1. **`DebtController::update` — `backend/app/Http/Controllers/DebtController.php`**:
   - سطر 67: فحص ملكية الدين نفسه (`where('id')->where('user_id', Auth::id())`).
   - سطر 72: القاعدة `client_id => 'nullable|exists:clients,id'` — تسمح بأي client_id في النظام.
   - **سطر 100: `Client::find($newClientId)` بلا أي `where('user_id', ...)`** → يمكن نقل دين مستخدم A إلى عميل (زبون) يخص مستخدم B، وقراءته لاحقاً ضمن زبائن B (تسريب بيانات وتلوث أعباء). (اختبار موجود: `DebtControllerCrossTenantTest` يغطي الإنشاء فقط، وليس التعديل.)
2. **`OrderController::store` — سطر 308**: `Product::lockForUpdate()->findOrFail($item['product_id'])` **بدون فلترة ملكية**. ثم الترحيل/الخصم يعتمد على `$product->user_id` (سطر 331/386). يسمح بمعالجة/خصم مخزون منتج يخص مذخر/مستخدم آخر إذا عُلِم `product_id` (تلاعب بالمخزون بعيد المدى). نفس التحفظ على `MarketplaceListing::findOrFail` (سطر 313) دون التحقق أن `makhkhir_id` = `drugStoreId` إلا ضمن مقارنة `product_id`.

### مُصحَّح (تحقّق إيجابي)
- **`PharmacyPosController::checkout`**: يقيد `pharmacy_inventory_id` بـ `pharmacy_id` (أسطر 151-154) و`client_id` بـ `user_id` (أسطر 234-236). اختبار `PharmacyPosCrossTenantTest` يغطيها (6 سيناريوهات ناجحة).
- **دوال `SubscriptionController` الإدارية** داخل مجموعة `admin.role` — ليست معرّضة.
- `OrderController::index` يفلتر بـ `drug_store_id/ pharmacy_id / cashier_id / supplier_id = Auth::id()`.

### مواضع مشبوهة إضافية تستحق فحصاً في المرحلة 1
- `OrderController::updateOrder` و`returnOrder` (سطر 73: `Order::findOrFail` دون فلترة ثم تحقق يدوي داخل المصفوفة) — التحديث في `updateOrder` يحتاج فحصاً دقيقاً لمدى تحقق الملكية قبل `save()`.
- `SupplierController::toggleOrderItem` يستخدم `OrderItem::findOrFail` ثم يتحقق `$order->supplier_id/drug_store_id == Auth::id()` — آمن شكلياً.
- `AdminController::getAllOrders` ونظائرها للقراءة الإدارية — مقصودة.
- `ImageOrderController::uploadAndExtract` / `OcrExtractionService` — لا تلمس بيانات مستقل، لكن إخراج `ocr` قد يقرأ صوراً من مرات أخرى (فحص لاحق).

> خلاصة: العد العكسي «يجب إنشاء **Global Scope** مركزي لكل نموذج عميل» هو الإصلاح الجذري المطلوب في المرحلة 3.2.

---

## 5) Feature Gating و Plan Limits — المواضع الدقيقة

### 5.1 Feature Gating (Middleware `EnsureFeatureEnabled`)
- السجل: `backend/config/features.php` — المصدر الوحيد لمفاتيح الميزات. **المفتاح الافتراضي**: `default: false` للميزات المدفوعة (`ai_assistant`, `ocr`) و`true` للميزات الأساسية (`pos`, `inventory`, `marketplace`, `branches`, `drug_master`, `deliveries`, `bonuses`, `warranty`, `staff`, `debt_management`, `advanced_reports`…) مع دعم مفاتيح `legacy`.
- التنفيذ: `app/Http/Middleware/EnsureFeatureEnabled.php`:
  - يجمع الميزة المرغوبة بفاصلة (any-of).
  - `AdminAuthorization::isAdmin()` ← bypass دائم.
  - نوع الحساب `store` ← bypass (متجر مجاني).
  - لا اشتراك نشط أو الميزة غير مفعّلة في الخطة ← `403` مع `code: FEATURE_NOT_AVAILABLE` ورسالة عربية.
- **التطبيق على المسارات** (ضمن `routes/api.php`): `feature:ai_assistant` (77)، `feature:drug_master` (140)، `feature:ocr` (163, 164, 315)، `feature:marketplace` (178-183)، `feature:debt_management` (190)، `feature:deliveries` (201)، `feature:branches` (242)، `feature:bonuses` (253)، `feature:warranty` (264)، `feature:staff` (276)، `feature:pos` (317)، `feature:advanced_reports` (326).
- **ثغرة معمارية**: التطبيق **يدوي per-route** — أي مسار جديد ينسى إضافة الـ feature سيكون مكشوفاً. المرحلة 3.2 تطلب Middleware مركزي مطبّق على كل مسار.
- **تمرير حسابات الموظفين**: الفحص يعتمد على `$user->subscription` الفعال؛ الموظف (supplier/worker/cashier/captain) بلا اشتراك خاص به → يعتمد على `parent_id` (تحقق لاحق).

### 5.2 Plan Limits (Middleware `EnforcePlanLimit` + `CheckSubscription` + `PlanLimits`)
- **`app/Http/Middleware/EnforcePlanLimit.php`** (alias `limit`):
  - `limit:products` (api.php:129) على `POST /products`.
  - `limit:warehouses` (227) على `POST /warehouses`.
  - `limit:branches` (245) على `POST /branches` داخل group `feature:branches`.
  - `limit:users` (277) على `POST /admin/users` داخل group `feature:staff`.
  - يتجاهل الإداريين، وقيم `max_*` الصفرية/اللانهاية، يرد `403` برسالة عربية عند `count >= limit`.
- **`app/Services/PlanLimits.php`**: DEFAULTS — `max_products=1000`, `max_users=10`, `max_branches=1`, `max_warehouses=2`؛ مع خريطة slug→limits (مثل `basic`)؛ دالة `limitFor()` عبر `latestFor()` للاشتراك الفعّال.
- **`CheckSubscription`**: يملك منطق حد مشابه (أسطر 44-57) لكنه **غير مربوط بأي مسار** (dead code).
- **الخللات**:
  1. `POST /import/execute` (api.php:114) **بدون** `limit:products` → استيراد Excel يتجاوز حد المنتجات **فوراً** (وهذا تماماً ما حذّرت منه المهمة).
  2. وسائل إضافية لإنشاء المنتجات غير متضمَنة: `POST /pharmacy/inventory/add`، `addFromImage`، `POST /products/{productId}/batches`، `BonusController` (إنشاء عروض بلا حد)، إلخ.
  3. لا يوجد حد على `clients`، `debts`، أو إنشاء الطلبات.
  4. `Count` القائم يعتمد على `$request` (يسقط إلى 0 إن لم يُمرَّر) — التطبيق عند الاستيراد غير موجود أصلاً.

---

## 6) التحقق من الدفع وتفعيل الاشتراك

### 6.1 التدفق الآمن (مصمم جيداً)
- **`PaymentController::createCheckout`** (asر payments/: 40-103):
  - يقبل `plan_id` + `billing` فقط (مع `exists:plans,id` و`in:monthly,yearly`).
  - خطة = `Plan::where('id')->where('is_active', true)`.
  - **السعر محسوب server-side**: `$plan->priceFor(accountType, billing)` ثم `round($baseUsd * Setting::get('usd_to_iqd_rate','1500'))` → أحياناً IQD.
  - `Payment` يُنشأ بحالة `pending` في معاملة + `AuditLogger::log('payment.checkout')`.
  - `provider()->createCheckout()` يعيد `redirect_url`؛ الخلل → `failed` + 502.
- **`PaymentController::manualRequest`** (105-174): دفع يدوي احتياطي (بدون بيانات بطاقة)، مبلغ من الخطة أيضاً، يُنبّه كل المشرفين، ويبقى `pending` حتى يعتمد المشرف.
- **التحقق**: `PaymentController::providerCallback` (197-227)؛ **الرقم العام** يعيد الاتصال بالبوابة: `provider()->verify($payment, payload)` ثم فقط عند `'paid'` تتحول الحالة → `activateForPayment`. لا يُثق بالـ payload مباشرة.
- **`ZainCashProvider`**: `confirmIdentity()` (154-172) يعيد التحقق: نفس الـ reference، نفس المبلغ (float compare)، ونفس العملة.
- **`activateForPayment`** (372-404): `extend` إن كان نفس plan نشط، وإلا `changePlan`، وإلا `activate`؛ و**يحوّل store → pharmacy بعد الدفع المحقّق فقط** (`convertStoreToPharmacy` 411-439 مع Audit log + notification).
- **`SubscriptionService::activate`**: معاملة DB + `AuditLogger::log('subscription.activate')` + `AppNotification('subscription_active')`.

### 6.2 المحاكاة (Sandbox فقط)
- `simulateConfirm` (259-301): `simulationEnabled()` تشترط `APP_ENV ∈ {local,testing,development}` **و** `PAYMENT_SIMULATE=true` → وإلا 404.
- `ZainCashProvider::isSimulated()` (139-147): يتطلب أيضاً غياب بيانات `merchant_id`/`secret`.
- الاختبارات تغطي: الرفض في production، الرفض عند غياب العلم حتى في sandbox، رفض المبلغ المرجعي الخاطئ، رفض استنساخ transaction_id مكرر (`test_duplicate_paid_callback_does_not_activate_twice`)، إلخ — **كلها ناجحة**.

### 6.3 ملاحظات
- لا يوجد **rate-limit** على `payment/callback`/`simulate` (بدون auth) لكن لا يمكن تفعيلها سوى عبر verify.
- `payment.status` (232-249) يفلتر بـ `user_id = Auth::id()`.

---

## 7) Impersonation

- **المسارات**: `POST /admin/manage/impersonate/{id}` (api.php:370) و`POST /admin/manage/impersonation/leave` (371) داخل `super.admin` group (342-376).
- **`AdminPortalController::impersonate` (≈878-896)**:
  - `guardFull()` ← super_admin فقط.
  - يرفض التقمّص على حساب إداري (`لا يمكن الدخول كحساب إداري`, 878).
  - يُنشئ توكن مخصصاً عبر `createToken('impersonation')`.
  - `AuditLogger::log('impersonation.start', ...)` بمعرف الهدف.
- **`leaveImpersonation` (≈896-905)**: `guardFull()`، validation لمرجع المدير، سحب التوكن، `AuditLogger::log('impersonation.end', ...)`.
- **أسئلة للتحقق في المرحلة 1**: confirm تفعيل منع الوصول للتوكن أثناء التقمّص إلى نقاط الـ admin (اختبار قائم: `test_impersonation_generates_token_and_logs` ناجح)؛ وسجل audit-log يوجد `test_audit_log_has_no_delete_route`.

---

## 8) الأسعار المثبتة (hard-coded)

| الموقع | القيمة | ملاحظة |
|---|---|---|
| `database/seeders/PlanSeeder.php` (:25-28) | تجريبي = 0 | trial |
| `PlanSeeder.php` (:41-45) | أساسية: 5/5/48/6/58 USD | monthly/yearly × pharmacy/drug-store |
| `PlanSeeder.php` (:59-63) | متقدمة: 15/15/144/18/173 USD | |
| `PlanSeeder.php` (:77-81) | برايم: 25/25/240/30/288 USD | |
| `database/seeders/AdminPortalBackfillSeeder.php` (:40) | برايم: 30/30/300 USD | تناقض مع 25/240 أعلاه! |
| `app/Http/Controllers/SettingsController.php` (:54,58,63) | defaults `'5'`, `'15'`, `'35'` | keys `plan_basic_price/plan_smart_price/plan_prime_price` — لصفحة ترقية المتجر فقط |
| `app/Services/PlanLimits.php` | limits افتراضية (أرقام) | أعلاه |

- **لا يوجد** `greenhill` أو أي hard-coded سعر في منطق الدفع الفعلي (المبلغ دائماً من DB).
- **نتيجة حرجة للعملة**: الأسعار في DB **بالدولار** وتُحوَّل إلى IQD عبر `Setting::get('usd_to_iqd_rate', '1500')` — وهو ما يناقض ادعاء «العملة IQD» ويجعل صفحة ترقية المتجر تعرض USD أو تتجاهل السعر المخزّن (مصدر تضارب). ومن الأخطاء: **مفتاح السعر ليس مُصادَق عليه** على الخطة (أي خطة دون سعر = 0).

---

## 9) حالة الاختبارات الحالية (بعد التشغيل المباشر)

`phpunit.xml`: DB=sqlite `testing.sqlite`، APP_ENV=testing، PAYMENT_SIMULATE=true. النتيجة: **81 اختبار، 76 ناجح، 5 فاشل (2 Errors + 3 Failures)**.

| الاختبار | النتيجة | السبب الجذري |
|---|---|---|
| `OrderControllerTest::test_orders_payment_columns_are_present_after_ensure_helper` | **Error** | `ReflectionException: Method OrderController::ensureOrdersPaymentColumns() does not exist` — الاختبار يشير لدالة حُذفت/أُعيدت تسميتها. |
| `OrderControllerTest::test_orders_can_store_selected_supplier_and_delivery_method` | **Error** | `FOREIGN KEY constraint failed` — الاختبار يُدخل `drug_store_id` يتطلب صف user موجود، لكن الـ User المُنشأ لهذا الغرض لا يملك `id=1` بالضرورة (seeding/order) → `orders` FK يفشل. اختبار هش. |
| `OrderSupplierAssignmentTest::test_order_can_be_created_using_drug_store_id_when_supplier_id_is_missing` | **Failure (403 بدل 201)** | `POST /orders` يرفض (403) — على الأغلب بوابات اشتراك/feature محصورة في بيئة الاختبار، أو أن `drug_store_id` لا يؤدي إلى `supplierId` كما يتوقع الاختبار. |
| `SupplierControllerTest::test_supplier_cannot_view_orders_before_manager_approval` | **Failure** | يتوقع ألا يرى الـ supplier طلب `pending`، لكن القائمة تضمّنه (افتراض enterprise قبل تغيير منطق الموافقة). العد: `assertNotContains($pendingOrder->id ...)` يفشل. |
| `SupplierControllerTest::test_manager_must_select_supplier_before_approving_order` | **Failure (200 بدل 422)** | `acceptOrder` بلا `assigned_supplier_id` ينفذ بدل أن يرجع 422 — لأن fluent validation في `acceptOrder` تُنشئ الـ 422 فقط عند قبول `assigned_supplier_id` الفاشل؛ إن غاب الحقل لا يوجد `required` صريح. |

> الناجح جداً يغطي: كل مسار الدفع الضعيف (PaymentFlowTest)، عزل POS (PharmacyPosCrossTenantTest)، وخطة‌/ميزات/حساب store. **نوصي بتعادل أو إصلاح الاختبارات الخمسة في بداية المرحلة 1 قبل إضافة السيناريوهات الجديدة.**

---

## 10) أخطر 10 مشاكل (مرتبة تنازلياً)

1. **لا يوجد عزل Tenant على مستوى الخرائط (Global Scope غائب)** — التصفية يدوية ومتفرّقة، مع نقاط IDOR مؤكدة أعلاه (القسم 4). أعلى خطراًّ على بيانات العملاء المتعددة.
2. **`DebtController::update` (سطر 100) `Client::find($newClientId)` دون فلترة ملكية** — نقل/تسريب ديون بين المستأجرين.
3. **`OrderController::store` (سطر 308) `Product::lockForUpdate()->findOrFail` دون `where('user_id')`** — تلاعب/خصم بمخزون مستأجر آخر وتجاوز FEFO.
4. **`POST /import/execute` بدون `limit:products`** ووسائل إنشاء منتجات أخرى غير مقيّدة — تجاوز حد الخطط بعشرات الآلاف (Excel هو المسار المذكور في المهمة).
5. **Feature Gating و Plan Limits مطبّقة يدوياً per-route** ووسط لا في نموذج مطلوب التحديث، و`check.subscription` غير مربوط أصلاً — أي مسار جديد ينسى الـ feature يصبح مكشوفاً؛ والإصلاح المركزي مطلوب في 3.2.
6. **قاعدة تعديل/حذف على موارد محدودة غائبة بعدة وحدات (clients/debts/orders/batches/bonus)** + حدودها تعتمد على عدّ غير شامل.
7. **عدم ملاءمة SQLite للإنتاج**: `database is locked` حتمي تحت الحمل (يبرهن المرحلة 2)، وترحيل إلى PostgreSQL مطلوب (3.1). (التخصيص الآن: ننتظر قياس k6 لإثباته.)
8. **عملة مخزّنة USD مع تحويل يدوي لسعر الصرف (IQD)** وتناقض سعر AdminPortalBackfillSeeder (30/30/300) مع PlanSeeder (25/240) — مصدر حسابات خاطئة وأخطاء توثيق.
9. **مشروع غير Git واختبارات 5 فاشلة** (بما فيها 2 خطأ مرجعي في OrderControllerTest) — قاعدة الفروع/الـ commit، وقاعدة «لا تطلق على اختبارات حمراء» غير محقّقتين حتى الآن.
10. **N+1 والأداء غير مُقاس**: روابط `with(['orderItems.product', ...])` موجودة لكن لا يوجد قياس لعدد الاستعلامات لكل صفحة؛ سيقاس خصيصاً في المرحلة 2 (Telescope/Debugbar، عتبة 30).

### ملاحظات بيئية لإفادة المتابعة
- **كلمة مرور superadmin@example.com غير معروفة** → لا يمكن تسجيل دخول Super Admin في المتصفح بالحساب الجاهز حتى نعيد التعيين (سيقترح مسار طرح كلمة مرور جديدة في بداية المرحلة 1، بموافقتك).
- الأداة/CSP قد تقتل أشجار العمليات للـ backend الناجي (أُطلق عبر `Start-Process php`)؛ front ناتج عن `Start-Process cmd.exe /c npm run dev`.
- طلب `Invoke-WebRequest` يشوّه العربية في الاستجابة — الاعتماد على علامات إنجليزية في التحقق (DAWMAK, yellow-500).

---

## الخطوة التالية (بانتظار موافقتك — لا تعديل قبلها)

بعد موافقتك على هذا التقرير:
1. **تهيئة Git**: `git init` في `smart_pharmacy_fixed_v6` (لتفعيل قاعدة الفروع/الـ commits) + commit أولي لنسخة المرحلة صفر.
2. **بدء المرحلة 1 (E2E بلاي رايت حقيقي بالمتصفح)**: تثبيت `@playwright/test` + `chromium`، تشغيل backend/frontend، إنشاء Seeder اختبار (pharmacy_a، pharmacy_b، مذخر، متجر، Super Admin، Support Admin، Basic بلا AI/Branches، منتجات/طلبات)، وتنفيذ السيناريوهات a→g مع تسجيل فيديو/شاشات وإخراج `docs/AUDIT_01_E2E.md`.
   - **سيُطرح أيضاً سؤال إعادة تعيين كلمة مرور الـ Super Admin** (ضروري لتسجيل الدخول الفعلي بالمتصفح) — يرجى الموافقة/الاختيار عندها.

**انتهى التقرير — في انتظار موافقتك للانتقال.**