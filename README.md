# Smart Pharmacy - نظام إدارة الصيدليات والمتاجر الدوائية

نظام متكامل لإدارة الصيدليات والمذاخر (المتاجر الدوائية) مع سوق إلكتروني للربط بينهما.

---

## 📋 نظرة عامة على النظام

النظام عبارة عن **منصة SaaS** تربط ثلاثة أطراف:
1. **الصيدليات (Pharmacies)** - تبحث عن الأدوية وتطلبها من المذاخر
2. **المذاخر/المتاجر الدوائية (Drug Stores)** - تعرض منتجاتها للبيع
3. **الكاشير (Cashiers)** - يديرون المبيعات ونقطة البيع

---

## 🏗️ بنية النظام (Architecture)

```
smart_pharmacy_fixed_v6/
├── frontend/              # تطبيق React (واجهة المستخدم)
│   ├── src/
│   │   ├── components/    # 23 مكون React
│   │   ├── hooks/         # Hooks مخصصة (ماسح الباركود)
│   │   ├── App.jsx        # المدخل الرئيسي والتوجيه
│   │   └── axios.js       # إعداد الاتصال بالخادم
│   └── vite.config.js     # إعداد Vite مع Proxy
│
├── backend/               # خادم Laravel (API)
│   ├── app/
│   │   ├── Http/Controllers/  # 21 controller
│   │   ├── Models/            # 16 model
│   │   └── Services/          # خدمات (OCR, Forecasting)
│   ├── database/
│   │   └── migrations/        # 43 ملف هجرة
│   ├── routes/api.php         # جميع مسارات API
│   └── .env                   # إعدادات قاعدة البيانات (SQLite)
│
└── README.md
```

### التقنيات المستخدمة
| الطبقة | التقنية |
|--------|---------|
| **واجهة المستخدم** | React 18 + Vite + Tailwind CSS |
| **الخادم** | Laravel 11 (PHP 8.2) |
| **قاعدة البيانات** | SQLite (افتراضي) / MySQL |
| **المصادقة** | Laravel Sanctum (Bearer tokens) |
| **الباركود** | BarcodeDetector API + QuaggaJS |
| **OCR** | Tesseract-OCR + Tesseract.js |
| **AI** | Gemini API / OpenAI / ردود محلية |

---

## 👥 الأدوار والصلاحيات

| الدور | الوصف | المسارات المتاحة |
|-------|-------|-----------------|
| `admin` | مدير النظام | لوحة الإدارة، المستخدمين، المهام، التقارير، المخزون، نقطة البيع |
| `pharmacy` | صيدلية | المتجر الإلكتروني، الطلبات |
| `drug_store` | مذخر (متجر دوائي) | المخزون، المتجر، نقطة البيع، المبيعات، الإدارة |
| `supplier` | مجهز | طلبات التجهيز، الإحصائيات |
| `cashier` | كاشير مبيعات | نقطة البيع، الطلبات |
| `worker` | عامل | المهام |
| `captain` | مندوب توصيل | التوصيل، البوابة الخاصة |

---

## 🔄 سير العمل الرئيسي

### 1. سوق المذاخر (Marketplace)
```
صيدلية ← تتصفح المذاخر ← تشوف منتجاتهم ← تضيف للسلة ← ترسل طلب ← المذخر يستلم ← يوافق/يرفض ← تجهيز ← توصيل
```

### 2. المخزون وإدارة المنتجات
```
إضافة منتج → تحديد اسم/سعر/كمية/صلاحية/باركود → إدارة الدفعات → بونص → تصدير CSV
```

### 3. نقاط البيع (POS)
```
بحث عن منتج ← إضافة للسلة ← اختيار مجهز ← طريقة دفع ← إرسال الطلب ← طباعة إيصال
```

### 4. الماسح الضوئي (Barcode Scanner)
```
تصوير باركود ← BarcodeDetector API محلي ← QuaggaJS (fallback) ← البحث عن المنتج ← تعبئة الحقول
```

### 5. OCR التعرف على النصوص من الصور
```
رفع صورة فاتورة/دواء ← خادم Laravel (Tesseract OCR) ← استخراج النص ← مطابقة مع المنتجات
```

---

## 🗄️ هيكل قاعدة البيانات

### الجداول الرئيسية

| الجدول | الوصف | أهم الحقول |
|--------|-------|-----------|
| `users` | المستخدمون | name, email, password, role, parent_id, store_name, store_color |
| `products` | المنتجات | user_id, name, scientific_name, price, quantity, expiry_date, barcode, image_path, bonus_quantity, bonus_threshold |
| `inventory_batches` | دفعات المخزون | product_id, batch_number, barcode, quantity, expiry_date |
| `orders` | الطلبات | pharmacy_id, drug_store_id, client_id, preparer_id, supplier_id, cashier_id, total_amount, discount_percent, status, payment_method, amount_paid, due_amount, change_due, delivery_method |
| `order_items` | عناصر الطلب | order_id, product_id, listing_id, quantity, price, is_bonus, is_prepared |
| `clients` | العملاء | user_id, name, email, phone, credit_limit, current_debt, balance_due, tier |
| `debts` | الديون | user_id, client_id, order_id, amount, status |
| `marketplace_listings` | عروض المتجر | makhkhir_id, product_id, marketplace_price, quantity_for_sale, discount_percent |
| `deliveries` | التوصيل | order_id, driver_id, driver_name, location_lat, location_lng, status |
| `order_events` | أحداث الطلب | order_id, user_id, event_type, note, meta |

### حالات الطلب (order status)
`pending → accepted → preparing → completed → delivered`
`pending → rejected / cancelled / returned`

---

## 📡 مسارات API (Routes)

جميع المسارات تحت `auth:sanctum` ما عدا `/api/register` و `/api/login`:

| المسار | الوظيفة |
|--------|---------|
| `POST /api/register` | تسجيل مستخدم جديد |
| `POST /api/login` | تسجيل الدخول |
| `POST /api/logout` | تسجيل الخروج |
| `GET/POST /api/products` | إدارة المنتجات |
| `POST /api/products` | إضافة منتج |
| `GET /api/products/by-barcode/{barcode}` | البحث ب الباركود |
| `GET/POST /api/orders` | إدارة الطلبات |
| `PUT /api/orders/{id}` | تعديل الطلب |
| `POST /api/orders/{id}/return` | إرجاع الطلب |
| `POST /api/image-order/upload` | رفع صورة OCR |
| `GET/POST /api/marketplace` | إدارة عروض المتجر |
| `GET /api/clients` | العملاء |
| `GET/POST /api/debts` | الديون |
| `GET/POST /api/deliveries` | التوصيل |
| `GET/POST /api/preparers` | المجهزون |
| `GET/POST /api/warehouses` | المستودعات |
| `POST /api/ai/chat` | المساعد الذكي |
| `GET/POST /api/settings/usd-rate` | سعر الدولار |
| `GET /api/suppliers` | قائمة المجهزين |
| `GET/POST /api/admin/users` | إدارة المستخدمين (للمدير) |
| `PATCH /api/supplier/orders/{id}/accept` | قبول طلب (للمجهز) |

---

## 🧩 المكونات الرئيسية (Frontend Components)

| المكون | الملف | الوظيفة |
|--------|-------|---------|
| **Login** | `Login.jsx` | تسجيل الدخول والتسجيل |
| **Sidebar** | `Sidebar.jsx` | القائمة الجانبية حسب الدور |
| **Dashboard** | `Dashboard.jsx` | لوحة الإحصائيات |
| **Inventory** | `Inventory.jsx` | المخزون، المتجر، المبيعات، الديون، الجرد، الخصومات، المجهزون |
| **Marketplace** | `Marketplace.jsx` | سوق المذاخر، المتجر الإلكتروني |
| **PosSystem** | `PosSystem.jsx` | نظام نقاط البيع (كاشير) |
| **Sales** | `Sales.jsx` | تقارير المبيعات والفواتير |
| **SupplierDashboard** | `SupplierDashboard.jsx` | لوحة المجهز (قبول/رفض/تجهيز الطلبات) |
| **Delivery** | `Delivery.jsx` | إدارة التوصيل والكباتن |
| **Debt** | `Debt.jsx` | إدارة الديون والمدفوعات |
| **Warehouses** | `Warehouses.jsx` | إدارة المستودعات |
| **AiAssistant** | `AiAssistant.jsx` | المساعد الذكي (AI) |
| **CaptainPortal** | `CaptainPortal.jsx` | بوابة المندوب |
| **AdminUserManagement** | `AdminUserManagement.jsx` | إدارة المستخدمين |
| **AdminTaskManagement** | `AdminTaskManagement.jsx` | إدارة المهام |
| **WorkerDashboard** | `WorkerDashboard.jsx` | لوحة العامل |
| **ReportsDashboard** | `ReportsDashboard.jsx` | التقارير المتقدمة |

---

## 🔧 Hooks المخصصة

### `useBarcodeScanner.js`
- يستمع لضغطات لوحة المفاتيح للبحث بالباركود
- يستخدم `BarcodeDetector` API (Chrome) للتصوير بالكاميرا
- Fallback: `QuaggaJS` للمتصفحات التي لا تدعم BarcodeDetector

---

## ⚙️ كيفية تشغيل المشروع

### الخادم (Backend)
```bash
cd backend
copy .env.example .env
php artisan key:generate
php artisan migrate
php artisan serve    # يستمع على localhost:8000
```

### الواجهة (Frontend)
```bash
cd frontend
npm install
npm run dev          # يستمع على localhost:5173
```

Vite يمرر طلبات `/api` إلى `localhost:8000` (Laravel) تلقائياً.

### OCR (Tesseract)
- النظام يحتاج Tesseract-OCR مثبت على الجهاز
- Windows: `C:\Program Files\Tesseract-OCR\tesseract.exe`
- Linux: `apt install tesseract-ocr tesseract-ocr-ara`

---

## 🔐 ملاحظات أمنية مهمة
- جميع المسارات محمية بـ `auth:sanctum`
- كلمات المرور مشفرة بـ `Hash::make` (bcrypt)
- كل مستخدم يرى فقط منتجاته (user_id scope)
- التوكن ينتهي تلقائياً ويتم مسح البيانات عند 401

---

## 🐛 مشاكل معروفة
1. `backend/index.php` هو API قديم مستقل (SQLite خاص) - غير مستخدم حالياً
2. بعض المكونات تفتقر إلى حالات التحميل (loading states)
3. لا يوجد pagination في بعض القوائم
4. `balance_due` و `current_debt` موجودان معاً في جدول العملاء
5. `frontend/frontend/` يحتوي نسخ مكررة من الملفات

---

تم التطوير باستخدام Laravel 11 + React 18 + Tailwind CSS
