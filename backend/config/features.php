<?php

/*
|--------------------------------------------------------------------------
| Feature registry (single source of truth for plan-gated features)
|--------------------------------------------------------------------------
|
| These are the ONLY feature keys the subscription system understands.
| Every gated route in routes/api.php must reference one of these keys.
|
|   key  => [
|      'label'   => Arabic label shown in the admin plan editor / subscription page
|      'default' => fallback value when a plan does not explicitly set the key.
|                   Add-on/premium features default to false; core features
|                   (POS, inventory, marketplace, notifications, ...) default
|                   to true so existing plans are not broken until an admin
|                   explicitly gates them.
|      'legacy'  => old key names that used to be stored, mapped onto this key
|                   so existing plans keep their intent without a migration.
|   ]
|
| Access is resolved from: active subscription -> current plan -> plan.features
| (see App\Services\SubscriptionService::featuresFor()).
*/

return [
    'ai_assistant' => [
        'label' => 'المساعد الذكي',
        'default' => false,
        'legacy' => ['ai'],
    ],
    'ocr' => [
        'label' => 'مسح الصور (OCR)',
        'default' => false,
        'legacy' => [],
    ],
    'pos' => [
        'label' => 'نقطة البيع',
        'default' => true,
        'legacy' => [],
    ],
    'inventory' => [
        'label' => 'إدارة المخزون',
        'default' => true,
        'legacy' => [],
    ],
    'marketplace' => [
        'label' => 'المتجر الإلكتروني',
        'default' => true,
        'legacy' => [],
    ],
    'reports' => [
        'label' => 'التقارير',
        'default' => true,
        'legacy' => [],
    ],
    'advanced_reports' => [
        'label' => 'التقارير المتقدمة',
        'default' => true,
        'legacy' => ['reports'],
    ],
    'bonuses' => [
        'label' => 'البونص والعروض',
        'default' => true,
        'legacy' => ['bonus'],
    ],
    'warranty' => [
        'label' => 'الضمان والاسترداد',
        'default' => true,
        'legacy' => ['warranty', 'returns'],
    ],
    'branches' => [
        'label' => 'الفروع المتعددة',
        'default' => true,
        'legacy' => ['multiBranch'],
    ],
    'deliveries' => [
        'label' => 'التوصيل',
        'default' => true,
        'legacy' => [],
    ],
    'debt_management' => [
        'label' => 'إدارة الديون والعملاء',
        'default' => true,
        'legacy' => ['debt'],
    ],
    'notifications' => [
        'label' => 'الإشعارات',
        'default' => true,
        'legacy' => [],
    ],
    'staff' => [
        'label' => 'إدارة الموظفين',
        'default' => true,
        'legacy' => [],
    ],
    'drug_master' => [
        'label' => 'قاعدة الأدوية',
        'default' => true,
        'legacy' => [],
    ],
    'import' => [
        'label' => 'استيراد المخزون',
        'default' => true,
        'legacy' => [],
    ],
];
