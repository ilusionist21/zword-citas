@echo off
title ZWord Citas - Desinstalar
if exist "%LOCALAPPDATA%\ZWordCitas\desinstalar.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\ZWordCitas\desinstalar.ps1"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\desinstalar.ps1"
)
