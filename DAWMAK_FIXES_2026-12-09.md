# DAWMAK - fixes applied 2026-12-09

## Backend
- DebtController: update / destroy / payOrderDebt now check ownership of debt, client and order, run inside a DB transaction with row locks.
- AuthController: real password reset (6-digit code sent by email, hashed, 15 min expiry, 5 attempts, revokes all tokens). New route POST /api/auth/reset-password.
- OtpController + Services/OtpSender: no fake "sent" message, never returns the code, 60 s cooldown per phone, 5 attempts, code stored hashed. Sends only through a configured channel (OTP_CHANNEL=webhook). Settings moved to config/services.php so `php artisan config:cache` works.
- Register requires a verified phone when OTP is enabled.
- users.business_address column + PUT /api/user/update-store accepts store_name, business_address, phone.
- Migrations to run: `php artisan migrate` (password_reset_codes, business_address).
- New tests: DebtUpdateDestroyCrossTenantTest, PasswordResetTest, OtpTest, LocationIsolationTest.

## Frontend
- Logout now clears every per-account localStorage key actually used by the app (including impersonation tokens).
- Forgot-password dialog: email -> code + new password -> done.
- PharmacySettings / DrugStoreSettings save to the server (localStorage is only a cache).
- Marketplace product search also matches barcode.
- quagga replaced by @ericblade/quagga2; axios and react-router-dom updated: `npm audit --omit=dev` = 0 vulnerabilities.
- Vendor chunk splitting in vite.config.js.

## Package hygiene
- Removed: .env and its 3 backups (they contained a real Gemini key), sqlite databases, logs, sessions, uploaded OCR/SmartScan images, e2e/load reports.
- Added .gitignore. .env.example now has MAIL_* and OTP_* settings.

## Still open
- Rotate the Gemini key (it was inside the zip).
- Production server: APP_ENV=production, APP_DEBUG=false, PostgreSQL, queue worker.
- Delivery tracking screen for pharmacy/store; currency/date formatting; vendor-level product search.
- Tests were written but not executed (no PHP dependencies available in the review sandbox); run `php artisan test`.
