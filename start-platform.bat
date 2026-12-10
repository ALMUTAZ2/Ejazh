@echo off
cd /d "%~dp0"
title Ejazati Portal - Start Platform

echo ==================================================
echo   Ejazati Portal - Saudi Energy
echo ==================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found. Please install Node.js first.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/3] Installing dependencies...
    call npm install --legacy-peer-deps
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo [2/3] Starting Admin API server on http://localhost:3001 ...
start /min "Ejazati Admin API" cmd /c "node server.mjs"

echo [3/3] Starting platform on http://localhost:3000 ...
echo Keep this window open while using the platform.
echo.

call npm run dev -- --open
echo.
echo Server stopped.
pause