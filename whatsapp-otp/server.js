import express from 'express'
import pino from 'pino'
import QRCode from 'qrcode'
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'

const PORT = Number(process.env.WA_OTP_PORT || 3009)
const TOKEN = process.env.OTP_WEBHOOK_TOKEN
if (!TOKEN || TOKEN.length < 24) {
  console.error('Set OTP_WEBHOOK_TOKEN (24+ random characters).')
  process.exit(1)
}
const AUTH_DIR = './auth_info'

const app = express()
app.use(express.json())

let sock = null
let latestQr = null
let isConnected = false
let connectedPhone = null

function normalizeIraqPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (/^07\d{9}$/.test(digits)) return '964' + digits.slice(1)
  if (/^9647\d{9}$/.test(digits)) return digits
  return null
}

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  const { version } = await fetchLatestBaileysVersion()

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['DAWMAK OTP', 'Chrome', '1.0.0'],
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update
    if (qr) {
      latestQr = qr
      isConnected = false
      console.log('[DAWMAK WA] QR updated - open http://localhost:' + PORT + '/qr to scan')
    }
    if (connection === 'open') {
      isConnected = true
      latestQr = null
      connectedPhone = sock.user?.id?.split(':')[0] || 'connected'
      console.log('[DAWMAK WA] Connected as', connectedPhone)
    }
    if (connection === 'close') {
      isConnected = false
      const statusCode = lastDisconnect?.error?.output?.statusCode
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut
      console.log('[DAWMAK WA] Closed. Reconnect:', shouldReconnect)
      if (shouldReconnect) {
        setTimeout(startWhatsApp, 3000)
      }
    }
  })
}

app.get('/', (_req, res) => res.redirect('/qr'))

app.get('/status', (_req, res) => {
  res.json({ connected: isConnected, phone: connectedPhone, hasQr: Boolean(latestQr) })
})

app.get('/qr', async (req, res) => {
  // open /qr?key=<OTP_WEBHOOK_TOKEN>
  if (req.query.key !== TOKEN) return res.status(403).send('Forbidden')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  if (isConnected) {
    return res.send(`<!doctype html><html dir="rtl" lang="ar"><body style="font-family:Tahoma,sans-serif;text-align:center;padding:40px;background:#f4f7fc">
      <div style="max-width:420px;margin:auto;background:#fff;padding:30px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08)">
        <h2 style="color:#059669">✓ واتساب DAWMAK متصل بنجاح</h2>
        <p style="color:#475569">الرقم المتصل: <strong dir="ltr">${connectedPhone}</strong></p>
        <p style="font-size:13px;color:#64748b">خدمة إرسال رموز التفعيل عبر الواتساب جاهزة الآن.</p>
      </div></body></html>`)
  }
  if (!latestQr) {
    return res.send(`<!doctype html><html dir="rtl" lang="ar"><head><meta http-equiv="refresh" content="3"></head><body style="font-family:Tahoma,sans-serif;text-align:center;padding:40px">
      <h3>جاري توليد رمز الـ QR للواتساب...</h3><p>سيتم تحديث الصفحة تلقائياً</p></body></html>`)
  }
  const qrDataUrl = await QRCode.toDataURL(latestQr, { width: 280, margin: 2 })
  res.send(`<!doctype html><html dir="rtl" lang="ar"><head><meta http-equiv="refresh" content="15"></head><body style="font-family:Tahoma,sans-serif;text-align:center;padding:40px;background:#f4f7fc">
    <div style="max-width:420px;margin:auto;background:#fff;padding:30px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08)">
      <h2 style="color:#0f172a">ربط واتساب DAWMAK</h2>
      <p style="color:#475569;font-size:14px">افتح واتساب من رقم المشروع (<strong>07711184987</strong>) &larr; الأجهزة المرتبطة &larr; ربط جهاز &larr; امسح الرمز:</p>
      <img src="${qrDataUrl}" alt="WhatsApp QR" style="margin:15px auto;border:1px solid #e2e8f0;border-radius:12px"/>
      <p style="font-size:12px;color:#64748b">تتحدث الصفحة تلقائياً كل 15 ثانية</p>
    </div></body></html>`)
})

app.post('/send-otp', async (req, res) => {
  const auth = req.headers.authorization || ''
  if (TOKEN && auth !== `Bearer ${TOKEN}`) {
    return res.status(401).json({ success: false, message: 'Unauthorized' })
  }
  if (!isConnected || !sock) {
    return res.status(503).json({ success: false, message: 'WhatsApp session not connected' })
  }

  const intl = normalizeIraqPhone(req.body?.phone)
  const message = String(req.body?.message || '').trim()
  if (!intl || !message) {
    return res.status(422).json({ success: false, message: 'Invalid phone or message' })
  }

  try {
    let targetJid = `${intl}@s.whatsapp.net`
    try {
      const results = await sock.onWhatsApp(intl)
      if (Array.isArray(results) && results.length > 0) {
        if (!results[0]?.exists) {
          return res.status(422).json({ success: false, message: 'هذا الرقم غير مسجل على واتساب.' })
        }
        if (results[0]?.jid) targetJid = results[0].jid
      }
    } catch (checkErr) {
      console.warn('[DAWMAK WA] onWhatsApp check warning:', checkErr?.message)
    }
    await sock.sendMessage(targetJid, { text: message })
    return res.json({ success: true })
  } catch (err) {
    console.error('[DAWMAK WA] send error:', err)
    return res.status(500).json({ success: false, message: 'Failed to send WhatsApp message' })
  }
})

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[DAWMAK WA OTP] listening on http://127.0.0.1:${PORT}`)
  startWhatsApp().catch((e) => console.error('[DAWMAK WA] init error:', e))
})
