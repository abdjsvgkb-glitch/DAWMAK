@echo off
chcp 65001 >nul
title Smart Pharmacy - Launcher
echo ============================================
echo   Smart Pharmacy - Starting all services
echo ============================================

set ROOT=%~dp0

echo [1/3] Starting Laravel backend (port 8000)...
start "Pharmacy Backend" /min cmd /c "cd /d "%ROOT%backend" && php artisan serve --host=127.0.0.1 --port=8000"

echo [2/3] Starting Queue worker (background jobs)...
start "Pharmacy Queue Worker" /min cmd /c "cd /d "%ROOT%backend" && php artisan queue:work --tries=3 --timeout=60"

echo [3/3] Starting React frontend (port 5174)...
start "Pharmacy Frontend" /min cmd /c "cd /d "%ROOT%frontend" && npm run dev"

echo.
echo All services started (minimized windows - do NOT close them).
echo App URL: http://localhost:5174
echo.
start "" http://localhost:5174
