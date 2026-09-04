import { useState, useEffect } from 'react'
import axios from '../axios.js'
import { BRAND } from '../branding'

function Login({ onLogin }) {
  /* ═══════════════════════════════════════════════
     AUTH STATE — untouched
     ═══════════════════════════════════════════════ */
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('pharmacy')
  const [isRegister, setIsRegister] = useState(false)
  const [error, setError] = useState('')

  /* ═══════════════════════════════════════════════
     UX STATE — new (visual only)
     ═══════════════════════════════════════════════ */
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 60)
    return () => clearTimeout(t)
  }, [])

  /* ═══════════════════════════════════════════════
     AUTH HANDLER — logic untouched
     ═══════════════════════════════════════════════ */
  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const url = isRegister ? '/register' : '/login'
      const roleMap = {
        drug_store: 'drug_store',
        store: 'store',
        pharmacy: 'pharmacy',
      }
      const selectedRole = roleMap[role] || role
      const payload = isRegister
        ? { name, email, password, password_confirmation: passwordConfirmation, role: selectedRole, account_type: selectedRole }
        : { email, password }

      const res = await axios.post(url, payload)
      onLogin(res.data.user, res.data.token)
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ ما')
      setShaking(true)
      setTimeout(() => setShaking(false), 500)
    } finally {
      setLoading(false)
    }
  }

  const toggleMode = () => {
    setIsRegister((r) => !r)
    setError('')
    setShaking(false)
    setShowPwd(false)
  }

  /* ── Staggered entry animation helper ── */
  const anim = (delay) =>
    ready
      ? { animation: `loginSlideUp .55s cubic-bezier(.23,1,.32,1) ${delay}s both` }
      : { opacity: 0 }

  return (
    <div className="min-h-screen flex bg-gray-50 dark:bg-gray-950">
      {/* ═══════════ LOGIN PANEL (RIGHT in RTL) ═══════════ */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 relative overflow-y-auto">
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-accent-500/40 to-transparent" />

        <div className="w-full max-w-md" style={anim(0.08)}>
          {/* Mobile brand */}
          <div className="lg:hidden text-center mb-8" style={anim(0)}>
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-brand-900 shadow-xl overflow-hidden mb-4 ring-1 ring-black/5">
              <img src="/logo.png" alt={BRAND.name} className="w-full h-full object-contain" />
            </div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight" dir="ltr">{BRAND.name}</h1>
            <h2 className="mt-2 text-gray-600 dark:text-gray-400 text-sm font-semibold">
              {isRegister ? 'إنشاء حساب جديد' : 'مرحباً بك في DAWMAK'}
            </h2>
          </div>

          {/* Desktop welcome */}
          <div className="mb-8 hidden lg:block">
            <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-1.5">
              {isRegister ? 'إنشاء حساب جديد' : 'مرحباً بك في DAWMAK'}
            </h2>
            <p className="text-gray-500 dark:text-gray-400 text-sm leading-relaxed">
              {isRegister
                ? 'أنشئ حسابك وابدأ إدارة صيدليتك ومخزونك وطلباتك.'
                : 'سجّل دخولك لإدارة صيدليتك ومخزونك وطلباتك.'}
            </p>
          </div>

          {/* Inline error */}
          {error && (
            <div
              className="flex items-center gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 px-4 py-3 rounded-xl mb-6 text-sm font-medium"
              style={shaking ? { animation: 'shake .4s ease-in-out' } : {}}
              role="alert"
            >
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">الاسم الكامل</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="input"
                  placeholder="أدخل الاسم الكامل"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">البريد الإلكتروني</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="input"
                placeholder="example@email.com"
                dir="ltr"
                autoComplete="email"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">كلمة المرور</label>
                {!isRegister && (
                  <button
                    type="button"
                    className="text-xs text-accent-600 dark:text-accent-400 hover:text-accent-700 dark:hover:text-accent-300 font-semibold transition-colors"
                  >
                    نسيت كلمة المرور؟
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="input pl-10"
                  placeholder="••••••••"
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-0.5"
                  tabIndex={-1}
                  aria-label={showPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPwd ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {isRegister && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">تأكيد كلمة المرور</label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  required
                  className="input"
                  placeholder="أعد كتابة كلمة المرور"
                  autoComplete="new-password"
                />
              </div>
            )}

            {isRegister && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">نوع الحساب</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'pharmacy', label: 'صيدلية', desc: 'صيدلية + متجر' },
                    { value: 'drug_store', label: 'مذخر', desc: 'مخزن + بيع جملة' },
                    { value: 'store', label: 'متجر', desc: 'بيع تجزئة' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRole(opt.value)}
                      className={`py-3 px-2 rounded-xl border-2 transition-all duration-200 text-center ${
                        role === opt.value
                          ? 'border-accent-500 bg-accent-50 dark:bg-accent-900/20 text-accent-700 dark:text-accent-300 shadow-sm'
                          : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <div className="text-sm font-bold">{opt.label}</div>
                      <div className="text-[10px] opacity-60 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-xl bg-accent-600 hover:bg-accent-700 active:bg-accent-800 text-white font-bold text-[15px] transition-all duration-200 shadow-lg shadow-accent-600/25 hover:shadow-accent-600/40 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-accent-500"
            >
              {loading && (
                <svg className="animate-spin h-4 w-4 text-white shrink-0" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              )}
              {loading
                ? isRegister ? 'جاري إنشاء الحساب...' : 'جاري تسجيل الدخول...'
                : isRegister ? 'إنشاء حساب' : 'تسجيل الدخول'}
            </button>
          </form>

          {/* Toggle login / register */}
          <div className="mt-6 text-center">
            <button
              onClick={toggleMode}
              className="text-sm text-gray-500 dark:text-gray-400 hover:text-accent-600 dark:hover:text-accent-400 font-semibold transition-colors"
            >
              {isRegister ? (
                <>لديك حساب بالفعل؟ <span className="text-accent-600 dark:text-accent-400">تسجيل الدخول</span></>
              ) : (
                <>ليس لديك حساب؟ <span className="text-accent-600 dark:text-accent-400">إنشاء حساب</span></>
              )}
            </button>
          </div>

          <div className="mt-10 text-center">
            <p className="text-[11px] text-gray-400 dark:text-gray-600">&copy; {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
          </div>
        </div>
      </div>

      {/* ═══════════ VISUAL PANEL (LEFT in RTL, desktop only) ═══════════ */}
      <div className="hidden lg:flex relative w-[55%] overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950">
        {/* Grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Glow orbs */}
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-accent-600/[0.08] blur-[140px]" />
        <div className="absolute -bottom-40 -right-20 w-[440px] h-[440px] rounded-full bg-success-500/[0.06] blur-[120px]" />

        {/* Decorative circles */}
        <div className="absolute top-[18%] left-[8%] w-40 h-40 rounded-full border border-white/[0.06]" />
        <div className="absolute bottom-[12%] right-[15%] w-56 h-56 rounded-full border border-white/[0.04]" />
        <div className="absolute top-[60%] left-[35%] w-20 h-20 rounded-full border border-white/[0.05]" />

        <div className="relative z-10 flex flex-col justify-center px-10 xl:px-14 w-full">
          {/* Logo */}
          <div style={anim(0)}>
            <img
              src="/logo.png"
              alt={BRAND.name}
              className="rounded-2xl ring-2 ring-white/15 mb-8 shadow-2xl object-contain"
              style={{ width: 72, height: 72 }}
            />
          </div>

          {/* Title */}
          <h1
            className="text-4xl xl:text-5xl font-black text-white leading-tight mb-3 tracking-tight"
            dir="ltr"
            style={anim(0.12)}
          >
            {BRAND.name}
          </h1>

          {/* Tagline */}
          <p className="text-brand-200 text-lg font-bold mb-1.5" style={anim(0.22)}>
            إدارة أذكى. مخزون أدق. شراء أسهل.
          </p>
          <p className="text-brand-300/60 text-sm max-w-md leading-relaxed mb-8" style={anim(0.3)}>
            كل صيدليتك ومذخرك في مكان واحد. نظام متكامل يربط فروعك ويدير مخزونك بذكاء.
          </p>

          {/* ── Floating UI Mockups ── */}

          {/* 1 · Product card */}
          <div
            className="absolute top-[9%] right-[6%]"
            style={{ animation: ready ? 'floatA 7s ease-in-out infinite' : 'none', opacity: ready ? 1 : 0, transition: 'opacity .8s .5s' }}
          >
            <div className="bg-white/[0.07] backdrop-blur-md rounded-2xl p-4 border border-white/[0.08] w-52 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-success-400/20 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-success-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                </div>
                <div>
                  <div className="text-white/80 text-xs font-bold">Amoxicillin 500mg</div>
                  <div className="text-success-400/80 text-[10px] font-semibold">30 capsules</div>
                </div>
              </div>
              <div className="mt-3 flex justify-between items-center">
                <span className="text-white/90 font-black text-base">$12.50</span>
                <span className="text-[10px] font-bold text-success-300 bg-success-500/15 px-2 py-0.5 rounded-full">In Stock</span>
              </div>
            </div>
          </div>

          {/* 2 · Order card */}
          <div
            className="absolute bottom-[26%] left-[5%]"
            style={{ animation: ready ? 'floatB 8s ease-in-out infinite 1s' : 'none', opacity: ready ? 1 : 0, transition: 'opacity .8s .7s' }}
          >
            <div className="bg-white/[0.07] backdrop-blur-md rounded-2xl p-4 border border-white/[0.08] w-56 shadow-2xl">
              <div className="flex items-center gap-2.5 mb-2.5">
                <div className="w-8 h-8 rounded-full bg-success-500/20 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4 text-success-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <div className="text-white/80 text-xs font-bold">Order #245</div>
                  <div className="text-brand-300/50 text-[10px]">Delivered to Al-Salam</div>
                </div>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-success-400 rounded-full w-full" />
              </div>
            </div>
          </div>

          {/* 3 · AI bubble */}
          <div
            className="absolute top-[50%] left-[3%]"
            style={{ animation: ready ? 'floatA 9s ease-in-out infinite 1.8s' : 'none', opacity: ready ? 1 : 0, transition: 'opacity .8s .9s' }}
          >
            <div className="bg-accent-600/[0.12] backdrop-blur-md rounded-2xl p-4 border border-accent-400/[0.12] w-48 shadow-2xl">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-4 h-4 text-accent-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                </svg>
                <span className="text-accent-300 text-xs font-bold">AI Assistant</span>
              </div>
              <p className="text-white/45 text-[10px] leading-relaxed">Restock suggestion: Amoxicillin based on 30-day sales trend.</p>
            </div>
          </div>

          {/* 4 · Stats widget */}
          <div
            className="absolute bottom-[8%] right-[16%]"
            style={{ animation: ready ? 'floatB 7.5s ease-in-out infinite .5s' : 'none', opacity: ready ? 1 : 0, transition: 'opacity .8s .8s' }}
          >
            <div className="bg-white/[0.07] backdrop-blur-md rounded-2xl p-4 border border-white/[0.08] w-40 shadow-2xl">
              <div className="text-success-400 text-xl font-black">+24%</div>
              <div className="text-white/45 text-[10px] font-semibold mt-0.5">Monthly Revenue</div>
              <div className="mt-2.5 flex gap-[3px] items-end h-5">
                {[35, 55, 40, 70, 50, 85, 65].map((h, i) => (
                  <div key={i} className="flex-1 rounded-sm bg-success-400/25" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login