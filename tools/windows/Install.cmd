@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-ZombiCraftTask.ps1"
set "result=%errorlevel%"
if "%result%"=="0" schtasks /Run /TN "ZombiCraft-Feedback-Codex"
if "%result%"=="0" set "result=%errorlevel%"
if not "%result%"=="0" echo Installation failed. Read the message above.
pause
exit /b %result%
