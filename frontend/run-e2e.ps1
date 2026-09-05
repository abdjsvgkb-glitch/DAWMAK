# Phase-1 E2E runner: requires the backend (8000) + frontend (5174) already running.
# Credentials are read ONLY from the environment or the encrypted opts store (never a repo file).
$ErrorActionPreference = 'Stop'

if (-not $env:PW_ADMIN_EMAIL) {
  $opts = Get-Content "$env:APPDATA\opencode\opts\cloudClub.json" -Raw | ConvertFrom-Json
  $env:PW_ADMIN_EMAIL = 'admin@example.com'
  $env:PW_ADMIN_PASSWORD = $opts.admin1
}
$env:PW_API_URL = if ($env:PW_API_URL) { $env:PW_API_URL } else { 'http://127.0.0.1:8000' }
$env:PW_BASE_URL = if ($env:PW_BASE_URL) { $env:PW_BASE_URL } else { 'http://127.0.0.1:5174' }
$env:PW_WORKERS = if ($env:PW_WORKERS) { $env:PW_WORKERS } else { '1' }

Push-Location "$PSScriptRoot"
npx playwright test @args
$code = $LASTEXITCODE
Pop-Location
exit $code