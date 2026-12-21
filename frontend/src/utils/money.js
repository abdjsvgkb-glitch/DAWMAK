// توحيد العملة: الدينار العراقي (IQD) هي العملة الأساسية للعرض، والدولار عرض ثانوي.
// كل القيم المخزنة في قاعدة البيانات تُعامل كدولارات، وتُحوّل عند العرض فقط.

export const DEFAULT_USD_IQD_RATE = 1500

// إرجاع سعر صرف صحيح (مع fallback آمن)
// no exchange linking: stored prices are shown as entered (IQD)
export const rateOf = () => 1

// تحويل دولار -> دينار (قيمة صحيحة)
export const toIQD = (usd, rate) => Math.round((parseFloat(usd) || 0) * rateOf(rate))

// تنسيق IQD بأرقام محلية
export const fmtIQD = (usd, rate) => `${toIQD(usd, rate).toLocaleString('en-US')} د.ع`

// تنسيق USD (للعرض الثانوي فقط)
export const fmtUSD = (n) => fmtIQD(n)

// عنوان مركّب: الدينار أساسي والدولار ثانوي
export const fmtMoney = (usd, rate) => `${fmtIQD(usd, rate)} (${fmtUSD(usd)})`

// مساعد للاستخدام في JSX: إرجاع رقم IQD مباشرة
export const iqdValue = (usd, rate) => toIQD(usd, rate)

export { toIQD as iqd }