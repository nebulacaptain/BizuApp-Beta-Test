@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Compilar POS ^& Data (.apk) para Android
echo ================================================================
echo   COMPILADOR DE POS ^& DATA (.APK) PARA ANDROID
echo ================================================================
echo Carpeta de trabajo: %CD%
echo.

if not exist "package.json" (
  echo [ERROR] No se encontro package.json en: %CD%
  echo Asegurate de descomprimir el proyecto completo y ejecutar este archivo
  echo dentro de la carpeta "native-android".
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se detecto Node.js. Descargalo desde https://nodejs.org
  pause
  exit /b 1
)

if exist "..\package.json" (
  echo [1/5] Compilando interfaz y conexion a la base de datos compartida...
  pushd ..
  call npm install
  call npm run build
  if errorlevel 1 (
    popd
    echo [ERROR] Fallo npm run build.
    pause
    exit /b 1
  )
  popd
  if exist "www" rmdir /s /q "www"
  xcopy /E /I /Y "..\dist" "www" >nul
)

echo [2/5] Instalando Capacitor Android...
call npm install
if errorlevel 1 (
  echo [ERROR] Fallo npm install en native-android.
  pause
  exit /b 1
)

if not exist "android" (
  echo [3/5] Generando proyecto nativo Android...
  call npx cap add android
)

echo [4/5] Sincronizando archivos y base de datos en Android...
call npx cap sync android

if exist "android\gradlew.bat" (
  echo [5/5] Compilando POSData-Android.apk con Gradle...
  pushd android
  call gradlew.bat assembleDebug
  set "BUILD_ERR=%ERRORLEVEL%"
  popd
  if "%BUILD_ERR%"=="0" (
    copy /Y "android\app\build\outputs\apk\debug\app-debug.apk" "POSData-Android.apk" >nul
    echo.
    echo LISTO! Tu archivo instalable esta en: %~dp0POSData-Android.apk
    echo Pasalo a tu celular Android por USB o WhatsApp y tocalo para instalar.
    explorer.exe "%~dp0"
  ) else (
    echo [AVISO] Gradle necesita Java 17 y Android SDK instalados.
    echo Puedes abrir el proyecto en Android Studio con: npx cap open android
    echo O compilarlo gratis en la nube con GitHub Actions (.github\workflows\build-exe-apk.yml).
  )
)
pause
