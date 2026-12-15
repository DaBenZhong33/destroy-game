@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Tools\Setup.ps1" -Interactive
if errorlevel 1 pause
