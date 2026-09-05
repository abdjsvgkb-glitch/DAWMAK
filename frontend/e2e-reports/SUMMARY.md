# E2E Audit — Smart Pharmacy (flows 09–18 + 20 + 21)

Date: 2026-09-05
Repo (official, single path): `C:\dev\dawmak`
Command (from `frontend`):
```
bash (PowerShell):
$opts = Get-Content "$env:APPDATA\opencode\opts\cloudClub.json" -Raw | ConvertFrom-Json
$env:PW_ADMIN_EMAIL='admin@example.com'; $env:PW_ADMIN_PASSWORD=$opts.admin1
$env:PW_API_URL='http://127.0.0.1:8000'; $env:PW_BASE_URL='http://127.0.0.1:5174'; $env:PW_WORKERS='1'
npx playwright test flow-21-coverage.spec.js   # + flow-09..18 + flow-20 specs
```
Requires `PAYMENT_SIMULATE=true` in `backend\.env` (ZainCash stays in sandbox) and servers on 8000/5174.

## Result: 35/35 passed (EXIT=0, 1 worker)

## Appendix A — PostgreSQL (المرحلة 3.1) 2026-09-05

- بعد نقل `dawmak` إلى PostgreSQL (55532/55432, `pgsql`), أُعيد تشغيل السيناريوهات **الـ35 نفسها**:
  ```
  $env:PW_DB_SOURCE='pg'; $env:PW_PSQL='...\pgsql16\pgsql\bin\psql.exe'
  npx playwright test flow-09..18 + flow-20 + flow-21
  → 35 passed (2.1m)
  ```
- **النتيجة: نفس الجدول أعلاه حرفياً** — كل خانة (وظيفي/أمني/مالي) والتصنيف الأمني (تأكيد ثغرتي المرحلة صفر، وفهم INC/C الخاص بـ import bypass) أعيد تشغيله أخضراً على PG، والبيانات المثبَتة في `proofs/*.jsonl` تطابق القيم.
- **الرجوع إلى SQLite**: تشغيل كامل للجناح على sqlite (`DB_CONNECTION=sqlite` في `.env` + إعادة تشغيل الـ backend + `PW_DB_SOURCE=sqlite`) → 42/46، وأعلى معايير PG: 41/46 — **مجموعة الفشل نفسها (flows 05/06/07)** وهي أعطال legacy في الـ specs (مستقلة عن قاعدة البيانات، موجودة قبل الترحيل)، والـ35 المعتمدة أخضر على القاعدتين مع تطابق التصنيف.
- **الأداة**: `e2e/helpers/db.js` — طبقة قراءة قاعدة بيانات محايدة (sqlite عبر `node:sqlite`، pg عبر `psql.exe` بحافز `|` وفصل أعمدة). `flow-21-coverage.spec.js` تستخدمها بدل القراءة المباشرة لـ `database.sqlite`.
- إصلاحات برمجية ضمن هذه المرحلة (ليست أخطاء منتج): destructure `{accounts, stamp}` في flows 03/04/05/06، `stamp`/`seeded` في 07/08، زر دور الصيدلية بـ regex في 01، وpoll لخيارات الوحدة في 08، و`Number()` حول `current_debt` في flow-20 (numeric PG → مقارنة صارمة).

| السيناريو | ماذا يؤكد الأخضر | التصنيف |
|---|---|---|
| 09 admin-creates-vendors (1) | admin ينشئ مجهزاً ويراه في قائمة الأعضاء | وظيفي إداري ✅ |
| 10 idor-tenancy-isolation (3) | عزل قراءة بين الشقق (orders غير مرئية للآخر)، محاولات تعديل عبر-المستأجر تُسجَّل دون تسريب، البوابة الإدارية ترى منتجات الجميع والمستأجر ممنوع | أمني/عزل ✅ |
| 11 feature-gating (4) | خطة التجربة ممنوعة من AI؛ admin/store تتجاوزان بالتصميم؛ **فرع (branches) غير مقيَّد للتجربة** (expect 403 → got 201 — Finding) | أمني + 🔴 Finding |
| 12 plan-limits (3) | حدود المخازن والموظفين مفروضة للمحاسبة التجريبية مع رسالة resource+cap للعميل؛ **لا سقف منتجات عند 80** (Finding) | أمني + 🔴 Finding |
| 13 payments-fidelity (5) | المبلغ محسوب خادمياً (رفض التلاعب السالب)، status مقيّد بالمالك (403/404 دون oracle)، confirm لمرة واحدة، فشل صريح → failed، **callback فارغ fail-open في sandbox** (Finding) | أمني + 🔴 Finding |
| 14 impersonation (3) | admin يتقمص مستأجراً ويتصرف ثم يغادر؛ لا تقمّص للأدمن (422)؛ المستأجر ممنوع (403) | أمني ✅ |
| 15 merchant-flow-ui (2) | سلسلة API approve→accept→start→complete نقداً وآجلاً؛ واجهة المورد تعرض الطلب كبطاقة مع زر الاعتماد | وظيفي ✅ |
| 16 product-ui (2) | واجهة الجرد تعرض منتجات seeded والبحث؛ منتج+دفعة عبر API ثم خطوة `POST /pharmacy/inventory/add` تظهر في UI | وظيفي ✅ |
| 17 ui-rtl (1) | التطبيق يقدم RTL بعد دخول الصيدلية (lang+dir مسجلان) | وظيفي ✅ |
| 18 employees-parent-id (2) | صيدلية تُنشئ كاشيراً مع parent_id ووراثة الصلاحيات؛ تكرار البريد مرفوض (422) | وظيفي/آمن ✅ |
| 20 phase0-A debt hijack | **ثغرة المرحلة صفر #1**: دَين الضحية (client) يعيد توجيهه/إيصاله لمستخدم آخر عبر `DebtController::update` بلا فحص ملكية client_id → إثبات عملي + لقطة | 🔴 ثغرة مؤكدة |
| 20 phase0-B order stock drain | **ثغرة المرحلة صفر #2**: `OrderController::store` يقبل `product_id` أجنبياً ويخفض جرد المالك بلا ملكية → إثبات عملي + لقطة | 🔴 ثغرة مؤكدة |
| 21 INC/A employee feature gates | موظف (cashier) خطة Basic: `/ai/chat` → 403 FEATURE_NOT_AVAILABLE بينما `/branches` → 200/201 و**مالك الستور يتجاوز** (ai=200) | سلوك تصميمي موثّق + أمني ✅ |
| 21 INC/B plan 10 ai refusal | صيدلية Basic (ai:false محفوظة): ai=403، branches=200 (افتراضي السجل true) | سلوك تصميمي موثّق ✅ |
| 21 INC/C quota vs import bypass | `POST /products` يفرض الحد (403 plan_limit_reached عند 5) لكن **import/execute وaddFromImage (feature:ocr) تتجاوزانه** (200، العدد 5→7) → تجاوز خطة مؤكد تنفيذياً | 🔴 ثغرة خطة |
| 21 INC/D cross-tenant order mutation | طلب حقيقي أنشأه pharmacyA (`supplier_id`=drugStore): تعديل/إرجاع من pharmacyB → 403، من المالك → 200 (Unauthorized/Un ، بدون تسريب) | أمني/عزل ✅ |
| 21 INC/E payment sandbox + replay | simulate/return 200 و302→`/subscription/payment/success` دون مصادقة (sandbox-only)، callback مكرر مرتين → تفعيل واحد (endsAt+paidAt مطابقان) = idempotency آمن | أمني ✅ |
| 21 INC/F impersonation guards | support_admin: admins/impersonate→403 وaudit-log→200؛ توكن التقمص لا يصل `super.only` (plans/admins→403 و`/admin/me`→403)؛ تقمص المستأجر→403 | أمني ✅ |
| 21 INC/G UI price fidelity | السعر المعروض في `/subscription` = 37,500 د.ع = 25 USD × rate 1500 = `payments.amount` (تطابق + لقطات 375/768/1440) | وظيفي/مالي ✅ |

## Proof files (e2e-reports/proofs/*.jsonl)

- **المرحلة صفر (ثغرتان مؤكدتان عملياً — لم تُصلحا):**
  - `phase0-debt-hijack.jsonl` — client خاص بالمهاجم، `DebtController::update` على debt آخر ينشئ adjustment لصالح المهاجم.
  - `phase0-order-stock-drain.jsonl` — منتج غريب في items يخفض جرد المالك (15→12) ويجبّر discount 0؛ عدّلنا بتقرير `statement` ثم تخفيض مهذب.
- **09–18 findings:** `branch-gating.jsonl` (branches غير مقيَّد للتجربة)، `plan-limit-products-not-observed.jsonl`، `payment-empty-callback.jsonl`، `payment-repeat-confirm.jsonl`، `payment-confirm-activation.jsonl`، `payment-return-url.jsonl`، `payment-callback-explicit-failure.jsonl`، `impersonation-leave-as-target.jsonl`، `impersonation-token-after-leave.jsonl`، `idor-order-mutation-probes.jsonl`، `plan-limit-warehouses.jsonl`، `plan-limit-staff.jsonl`.
- **flow-21 (7 أخضر، 6 ملفات):**
  - `flow-21-features.jsonl` — جولة INC/A (employee/owner) وINC/B (plan-10) كاملة.
  - `flow-21-plan-limits.jsonl` — plan LIMITQA (id 12): 5 عبر POST/products ثم 403، import/execute → +2 (200)، POST/products بعدها ما زال 403؛ addBatch=201، addFromImage=200 (إنشاء منتجات بلا حد).
  - `flow-21-orders.jsonl` — `orderId` حقيقي: foreign 403/403، owner 200.
  - `flow-21-payments.jsonl` — payer من طلب checkout؛ simulate→paid؛ return 302؛ callback مرتين → singleActivation=true.
  - `flow-21-impersonation.jsonl` — support_admin=403 على admin endpoints، impersonation token لا يمر `super.only`.
  - `flow-21-ui-price.jsonl` — 25×1500=37500 = UI = payments.amount.
- **لقطات:** `e2e-reports/per-test/flow21-ui-375|768|1440-*.png` (INC/G) + لقطتا phase-0.

## حقائق تأسيسية موثّقة (code + DB)

- **Feature registry defaults** (`backend/config/features.php`): فقط `ai_assistant` (legacy `ai`) و`ocr` افتراضياً `false`؛ البقية (branches, pos, inventory, marketplace, reports…) افتراض `true`. خطة Basic (id 10) تُلغي ai وتمنح branches — لذا "الموظف" ليس مقيَّداً على branches.
- **اشتراك تلقائي عند إنشاء أي مستخدم**: كل حساب جديد (حتى cashier) يحصل فوراً على خطة Basic نشطة — لا توجد حالة "بلا اشتراك" عملياً.
- **عزل الطلبات آمن**: `updateOrder`/`returnOrder` يستبعدان أي مستخدم خارج [drug_store_id, pharmacy_id, cashier_id, supplier_id] → 403 (Un authorized). الإرجاع يرفض completed/returned/rejected ويستعيد الجرد الأولوية التاريخي.
- **Payments**: `providerCallback` idempotent (يفعّل مرة واحدة)، و`simulateConfirm`/`returnToApp` عامّتان لكن sandbox-only (404 في الإنتاج عند إيقاف المحاكاة).
- **تجاوز الحد مدعوم بالمصدر**: `ImportController::execute` و`PharmacyInventory addFromImage` بلا أي `limit:*`؛ `limit:products` فقط على `POST /products` (api.php:129).
- **خوانق معلّقة بدرجة أدنى**: `searchAllProducts` يعرض منتجات كل المستخدمين (حد 20)؛ `addToInventory` يقبل منتجاً غريباً في صف جرد المستخدم (علاقة مرجعية بلا فحص ملكية).

## Git (المرحلة صفر: إثبات "تعديلات اختبار فقط")

```
commit da86ce3   (branch: initiative-2026-09/phase-1-authn-authz)
تعديلات على بنية الاختبار فقط:
  frontend/e2e/global-setup.js  — credentials من البيئة، توليد accounts.json (ديناميكي لكل تشغيل)
  frontend/e2e/helpers/accounts.js
  frontend/e2e/helpers/monitor.js
+ ملفات غير متتبعة: e2e/specs/*, flow-21-coverage.spec.js, run-e2e.ps1, e2e-reports/*
لا تغيير على أي ملف إنتاج (backend, frontend/src, config, migrations).
```

## Environment notes

- `accounts.json` يعاد توليده عند كل تشغيل (global-setup) — أرقام user id داخلية لكل جلسة تختلف (مثال INC/D: pharmacy 290/drugStore 292)؛ الأدلة تسجّل القيم الفعلية لحظة التشغيل.
- المسارات: لا نلمس غير `C:\dev\dawmak`؛ النسخ القديمة (Downloads\New folder… إلخ) تُترك على حالها بانتظار قرار المستخدم.
- `DB: backend/database/database.sqlite`؛ وأيضاً PostgreSQL (`dawmak`)؛ قراءة القاعدة من الـ specs عبر `e2e/helpers/db.js` (مدعوم sqlite+pg) لتحقق/متطلبات؛ نسخ احتياطية `bak-2026-08-01`/`bak-2026-09-02`/`bak_before_admin`.