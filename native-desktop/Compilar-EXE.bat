@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Compilar POS ^& Data (.exe) para Windows
echo ================================================================
echo   COMPILADOR DE POS ^& DATA (.EXE) PARA WINDOWS
echo ================================================================
echo Carpeta de trabajo: %CD%
echo.

if not exist "package.json" (
  echo [ERROR] No se encontro package.json en: %CD%
  echo Asegurate de descomprimir el proyecto completo y ejecutar este archivo
  echo dentro de la carpeta "native-desktop".
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se detecto Node.js en tu PC.
  echo Descargalo gratis desde https://nodejs.org y vuelve a ejecutar este archivo.
  pause
  exit /b 1
)

if exist "..\package.json" (
  echo [1/4] Compilando interfaz y conexion a Firebase Firestore...
  pushd ..
  call npm install
  if errorlevel 1 (
    popd
    echo [ERROR] Fallo npm install en la raiz del proyecto.
    pause
    exit /b 1
  )
  call npm run build
  if errorlevel 1 (
    popd
    echo [ERROR] Fallo npm run build.
    pause
    exit /b 1
  )
  popd
  if exist "web-dist" rmdir /s /q "web-dist"
  xcopy /E /I /Y "..\dist" "web-dist" >nul
  if not exist "build" mkdir "build"
  if not exist "build\icon.png" if exist "..\public\pwa-512x512.png" copy /Y "..\public\pwa-512x512.png" "build\icon.png" >nul
)

echo [2/4] Instalando Electron y Electron Builder...
call npm install
if errorlevel 1 (
  echo [ERROR] Fallo la instalacion de dependencias de Electron.
  pause
  exit /b 1
)

echo [3/4] Generando POSData-Setup.exe y POSData-Portable.exe...
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call npm run dist:win
if errorlevel 1 (
  echo [ERROR] No se pudo compilar el .exe. Revisa los mensajes de arriba.
  pause
  exit /b 1
)

echo.
echo [4/4] LISTO! Tus ejecutables estan en: %~dp0dist-win\
echo   - POSData-Setup.exe     (Instalador completo con acceso directo)
echo   - POSData-Portable.exe  (Version portable para probar al instante)
echo.
if exist "dist-win" explorer.exe "%~dp0dist-win"
pause
