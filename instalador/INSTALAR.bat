@echo off
title ZWord Citas - Instalador
if not exist "%~dp0instalador\instalar.ps1" (
  echo.
  echo Primero descomprime el .zip: clic derecho ^> Extraer todo. Luego abre INSTALAR.bat desde la carpeta.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
