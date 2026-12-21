# خريطة النقوصات والتحسينات لمشروع DAWMAK (`C:\dev\dawmak`)

**المشروع المعتمد:** `C:\dev\dawmak` (نسخة `2026-09-05` المربوطة بـ Git)  
**تاريخ الفحص:** `2026-12-08`

هذا الملف يضم كل **النقوصات المفقودة، الثغرات الأمنية، ومشاكل الواجهة والمنطق** التي يجب معالجتها في `C:\dev\dawmak` قبل الإطلاق التجاري، مرتبة حسب الأولوية.

---

## 1. الميزات المفقودة مقارنة بالنسخة الحية (Feature Gaps)

| # | الميزة | الحالة في `C:\dev\dawmak` | المطلوب تنفيذه | الأولوية |
|---|---|---|---|---|
| 1 | **رقم الهاتف والتحقق (Phone + OTP)** | ❌ غير موجود (`OtpController.php` غير موجود، ولا يوجد حقل هاتف في `Login.jsx` أو جدول `users`) | إضافة عمود `phone` (فريد) + `OtpController` + تفعيل إرسال/تحقق OTP فعلي عبر بوابة SMS/WhatsApp + إضافته في `Login.jsx` | عالية |
| 2 | **الماسح الذكي (`SmartScan`)** | ❌ غير موجود (`SmartScanService.php` وواجهة المسح الذكي غير موجودين) | إضافة `SmartScanService` وواجهة مسح الفواتير والجرد بالكاميرا مع ربطه بـ Gemini API عبر الهيدر | عالية |
| 3 | **قارئ الوصفات (`Prescription Reader`)** | ⚠️ جزئي (`OcrExtractionService.php` و `ImageOrderController.php` موجودان لكن يحتاجان تحسين الدقة والواجهة) | تحسين قراءة الوصفات الطبية في `OcrExtractionService` + تقليل timeout + واجهة واضحة لرفع الوصفة ومطابقة الأدوية في `PharmacyPos.jsx` | عالية |
| 4 | **تتبع التوصيل المباشر (`Delivery Tracking`)** | ⚠️ جزئي (المسارات موجودة في `DeliveryController.php` و `CaptainPortal.jsx` لكن واجهة تتبع الطلب من جهة الصيدلية/المتجر ناقصة) | إضافة شاشة/نافذة تتبع الطلب الحية للصيدلية والمتجر (`/orders/{id}/delivery-tracking`) + ربط تحديث موقع الكابتن بالخريطة | عالية |
| 5 | **استعادة كلمة المرور (`Forgot Password`)** | ❌ غير موجودة في `Login.jsx` | إضافة مسار `forgot-password` / `reset-password` في الباك-إند وربطه بزر "نسيت كلمة المرور؟" في `Login.jsx` | عالية |

---

## 2. ثغرات الأمان والخصوصية (Security & Multi-Tenancy)

| # | الثغرة | الموقع في `C:\dev\dawmak` | الحل المطلوب | الأولوية |
|---|---|---|---|---|
| 6 | **تسريب مواقع GPS بين المستأجرين** | `backend/app/Http/Controllers/LocationController.php` | حصر `locations()` بالمستخدم الحالي (`id`) وفريقه (`parent_id`) فقط (إلا لـ `admin`) | حرجة |
| 7 | **ثغرة IDOR في نقطة بيع الصيدلية** | `backend/app/Http/Controllers/PharmacyPosController.php` | التأكد من `Client::lockForUpdate()->where('user_id', $user->id)->findOrFail($request->client_id)` | حرجة |
| 8 | **ثغرة IDOR وقفْل الديون** | `backend/app/Http/Controllers/DebtController.php` | التحقق من ملكية `client_id` و `order_id` للمستخدم، ونقل `lockForUpdate()` داخل `DB::beginTransaction()` | حرجة |
| 9 | **عدم وجود Rate Limiting على الدخول والتسجيل** | `backend/routes/api.php` | إضافة `throttle:10,1` على `/login` و `throttle:50,1440` على `/register` | عالية |
| 10 | **مفتاح Gemini API في الـ URL** | `AiController.php`, `OcrExtractionService.php` | نقل المفتاح إلى هيدر `x-goog-api-key` لمنع تسريبه في `laravel.log` وتدوير المفتاح | عالية |
| 11 | **تسريب `localStorage` عند تسجيل الخروج** | `frontend/src/App.jsx` (`handleLogout`) | مسح `pharmacy_settings` و `store_settings` و `dawmak_settings` وإعادة المسار إلى `/` عند الخروج | عالية |

---

## 3. أخطاء الواجهة وتجربة المستخدم (UI/UX & Routing)

| # | المشكلة | الموقع | الحل المطلوب | الأولوية |
|---|---|---|---|---|
| 12 | **تكرار كلمة `DAWMAK` في القائمة الجانبية** | `frontend/src/components/Sidebar.jsx` | إزالة النص المكرر بجانب الشعار والاكتفاء بشعار واحد مرتب | متوسطة |
| 13 | **مسار `/orders` في الصيدلية والمتجر** | `frontend/src/App.jsx` | ربط `/orders` بعرض طلبات الشراء وتتبع التوصيل بدل توجيهه إلى `<Sales />` | عالية |
| 14 | **انقلاب الأرقام والنصوص الإنجليزية في RTL** | `frontend/src/index.css` والمكونات | تطبيق `dir="ltr"` وكلاس `.num-ltr` على الأسعار، النسب (`+24%`)، التواريخ، والباركود | متوسطة |
| 15 | **تجمد المتصفح عند طباعة فاتورة POS** | `frontend/src/components/PharmacyPos.jsx` | تأجيل `window.print()` بـ `setTimeout` أو استخدام نافذة معاينة غير حاجزة | عالية |
| 16 | **تضارب العملات (`$` و `د.ع`) وتنسيق التواريخ** | `Debt.jsx`, `PharmacyInventory.jsx`, `SubscriptionPage.jsx` | توحيد عرض العملة وتنسيق التواريخ المقروءة بدل ISO الخام (`2027-12-31T00:00...`) | متوسطة |
| 17 | **ربط الإعدادات بالباك-إند** | `PharmacySettings.jsx`, `DrugStoreSettings.jsx` | حفظ واسترجاع بيانات الصيدلية/المذخر من `SettingsController` في الباك-إند بدل `localStorage` فقط | متوسطة |
| 18 | **البحث في السوق (`/marketplace`)** | `frontend/src/components/Marketplace.jsx` | دعم البحث باسم الدواء والباركود والمادة الفعالة وليس باسم المذخر فقط | متوسطة |
| 19 | **بيانات وهمية أو قص في الجداول** | `Inventory.jsx`, `Debt.jsx` | إزالة أي بيانات تجريبية ثابتة ومنع قص عمود الإجراءات على الشاشات المتوسطة | متوسطة |

---

## 4. تحسينات البنية التحتية والأداء (Backend & Server)

| # | التحسين | الوصف | الأولوية |
|---|---|---|---|
| 20 | **تشغيل `PostgreSQL` في الإنتاج** | النسخة `C:\dev\dawmak` تدعم PostgreSQL بالفعل (`phase-3.1`) — يجب تفعيله على السيرفر بدل `SQLite` لتفادي `database is locked` | عالية |
| 21 | **تفعيل `Queue Worker` (Redis/Database)** | فصل إرسال الإشعارات، معالجة الـ AI/OCR، واستيراد Excel عن طلبات المستخدم المباشرة | متوسطة |
| 22 | **فصل كاش المتصفح والـ PWA** | التأكد من تحديث `sw.js` وتحديث أرقام الإصدار عند كل نشر جديد | منخفضة |

---

## خطة التنفيذ المقترحة (مرحلة بمرحلة)
1. **المرحلة 1 (الأمان والعزل):** إغلاق بنود `#6` إلى `#11` ورفعها على Git.
2. **المرحلة 2 (الميزات الناقصة):** إضافة رقم الهاتف/OTP (`#1`)، SmartScan (`#2`)، قارئ الوصفات (`#3`)، وتتبع التوصيل (`#4`).
3. **المرحلة 3 (إصلاحات الواجهة والمنطق):** بنود `#12` إلى `#19` + تحسينات الهوية البصرية.
4. **المرحلة 4 (النشر على السيرفر):** تفعيل PostgreSQL + Queue Worker ونشر النسخة الجديدة على `app.dawmak.app`.
