@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Tools\Run.ps1" %*
set "rc=%ERRORLEVEL%"
if not "%rc%"=="0" if "%~1"=="" pause
exit /b %rc%
