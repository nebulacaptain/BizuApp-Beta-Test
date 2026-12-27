# Instaladores Nativos — POS & Data v1.0.0

Carpeta con los ejecutables compilados listos para descargar e instalar directamente en **Windows** y **Android**, sincronizados con la nube y con respaldo local editable.

---

## 1. Windows (`.exe` — Instalador Tradicional con Asistente)

- **Archivo:** [Windows/POSData-Setup.exe](./Windows/POSData-Setup.exe) (72.02 MiB · Windows 64-bit)
- **Cómo instalar:**
  1. Haz doble clic en **`POSData-Setup.exe`**.
  2. Si Windows SmartScreen muestra aviso de editor desconocido, haz clic en **Más información** → **Ejecutar de todas formas**.
  3. Sigue el asistente tradicional en español:
     - **Bienvenida** → clic en **Siguiente**.
     - **Acuerdo de licencia** → clic en **Acepto**.
     - **Modo de instalación / Carpeta de destino** → elige tu ruta en `C:\` (por defecto `C:\Program Files\POS & Data`) usando **Examinar...** → **Instalar**.
     - **Finalizar** → crea accesos directos en el **Escritorio** y **Menú Inicio**, e inicia la app automáticamente.
- **Funcionamiento nativo:**
  - Arranca de forma **local-first** directamente desde los archivos instalados en `C:\` (funciona incluso sin internet).
  - Crea automáticamente tu respaldo editable en `Documentos\POSData\POSData-BaseDeDatos.txt`.
  - Incluye impresión térmica nativa **ESC/POS** por USB (cola RAW de Windows) o red local **LAN TCP 9100** y apertura de cajón **RJ11**.

---

## 2. Android (`.apk` — Instalador Nativo)

- **Archivo:** [Android/POSData-Android.apk](./Android/POSData-Android.apk) (5.21 MiB)
- **Cómo instalar:**
  1. Descarga **`POSData-Android.apk`** en tu teléfono o tablet Android.
  2. Ábrelo desde **Archivos** o las descargas del navegador.
  3. Si Android pide permiso por primera vez, habilita **"Instalar aplicaciones de esta fuente"** y toca **Instalar**.
  4. Al finalizar, ábrelo desde tu pantalla de inicio con el ícono de **POS & Data**; se conecta a la misma cuenta y base de datos en tiempo real que Windows.

---

## 3. Versión Portable y Paquete Completo (`.zip`)

En **GitHub Releases** y en los artefactos de GitHub Actions se publican automáticamente en cada actualización del repositorio:
- `POSData-Setup.exe` (Instalador tradicional Windows)
- `POSData-Portable.exe` (Ejecutable Windows portable sin instalación)
- `POSData-Android.apk` (Instalador nativo Android)
- `POSData-v1.0.0-Windows-Android-iOS.zip` (Paquete completo con guía iOS Safari)
- `latest-version.json` (Manifiesto automático de actualizaciones para todos los dispositivos)

👉 [Ver última versión publicada en GitHub Releases](https://github.com/nebulacaptain/BizuApp-Beta-Test/releases/latest)
