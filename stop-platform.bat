@echo off
title Ejazati Portal - Stop Platform (Ports 3000 & 3001)

echo ==================================================
echo   Stopping servers on ports 3000 and 3001
echo ==================================================
echo.

set FOUND=0
for %%p in (3000 3001) do (
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":%%p" ^| findstr "LISTENING"') do (
        set FOUND=1
        echo Stopping process PID %%a on port %%p ...
        taskkill /F /PID %%a >nul 2>&1
        if errorlevel 1 (
            echo [ERROR] Could not stop PID %%a. Try running as Administrator.
        ) else (
            echo [OK] Process %%a stopped.
        )
    )
)

if "%FOUND%"=="0" (
    echo [INFO] No process is currently listening on ports 3000 or 3001.
)

echo.
pause