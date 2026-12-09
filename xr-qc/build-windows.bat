@echo off
echo ===== Building XR QC Workstation installer =====
where node >/dev/null 2>nul
if errorlevel 1 goto nonode
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm install
if errorlevel 1 goto fail
call npm run dist
if errorlevel 1 goto fail
echo.
echo DONE. The installer is in the dist folder: XR-QC-Setup-1.0.0.exe
start "" dist
pause
exit /b 0
:nonode
echo Node.js not found. Install it from https://nodejs.org (LTS), then close this window and run again.
pause
exit /b 1
:fail
echo Build failed. Right-click this file and choose Run as administrator, then try again.
pause
exit /b 1
