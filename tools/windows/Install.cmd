@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-ZombiCraftTask.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" echo Installation failed. Read the message above.
pause
exit /b %result%
