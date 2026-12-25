import { useState } from 'react';
import { ArrowRight, Check, Download, Smartphone } from 'lucide-react';
import heroCoffeeImg from '../assets/images/cafe_bizu_hero_1797976665070.jpg';
import { buildAndDownloadInstallerZip } from '../utils/installerKit';
import { BizuBrandMark } from './BizuMinimalIcons';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  linkedBranchHint?: string | null;
  onContinueToLogin: () => void;
}

export function WelcomeHomeScreen({ linkedBranchHint, onContinueToLogin }: Props) {
  const [downloadedZip, setDownloadedZip] = useState(false);

  function handleDownloadKit() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    buildAndDownloadInstallerZip({
      appUrl: origin,
      branchId: linkedBranchHint,
    });
    setDownloadedZip(true);
    setTimeout(() => setDownloadedZip(false), 3200);
  }

  return (
    <div className="min-h-screen bg-transparent relative z-10 text-[var(--text-primary)] flex flex-col">
      {/* Top editorial navigation bar */}
      <header className="w-full bizu-topbar-glass sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BizuBrandMark className="w-10 h-10 text-[var(--text-primary)] shrink-0" />
            <div className="min-w-0">
              <span className="font-brand-cyber text-base sm:text-lg text-[var(--text-primary)] block leading-none">
                Bizu App
              </span>
              <span className="font-mono-num text-[11px] text-[var(--accent-secondary)] block mt-1 truncate">
                Cafe Bizu · Corte de Caja Diario
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadKit}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
            >
              {downloadedZip ? <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" /> : <Download className="w-3.5 h-3.5" />}
              <span>{downloadedZip ? 'Kit v1.0 .zip descargado' : 'Descargar Kit PC + Android + iOS (.zip)'}</span>
            </button>
            <button
              type="button"
              onClick={onContinueToLogin}
              className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] underline-offset-4 hover:underline transition-colors cursor-pointer"
            >
              Iniciar sesión
            </button>
          </div>
        </div>
      </header>

      {/* Main editorial hero */}
      <main className="flex-1 flex flex-col justify-center">
        <div className="max-w-7xl mx-auto w-full px-5 sm:px-8 py-10 sm:py-14 lg:py-16 space-y-14">
          {linkedBranchHint && (
            <div className="p-4 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-xs text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>
                  Enlace desde Windows detectado. Presiona <strong>Siguiente</strong> para iniciar sesión y abrir la sucursal vinculada.
                </span>
              </div>
              <button
                type="button"
                onClick={onContinueToLogin}
                className="text-xs font-bold text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                Ir al acceso ahora
              </button>
            </div>
          )}

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left column: Clear hierarchy & single primary CTA */}
            <div className="lg:col-span-6 space-y-7">
              <div className="space-y-4">
                <p className="text-xs font-medium text-[var(--accent-primary)]">
                  Cafe Bizu · Sistema de Caja Matutino y Vespertino
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-[var(--text-primary)]">
                  Tu corte diario de caja, claro desde el primer turno.
                </h1>
                <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-xl">
                  Controla comandas, compras con comprobante, cuadre por turno, hoja de cuaderno lista para compartir e impresión térmica, sincronizado en tiempo real entre tu PC Windows y tu celular Android.
                </p>
              </div>

              {/* Single focal primary action + quiet secondary download */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={onContinueToLogin}
                  className="bizu-btn-primary inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl text-sm font-bold cursor-pointer"
                >
                  <span>Siguiente</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleDownloadKit}
                  className="bizu-btn-secondary inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {downloadedZip ? (
                    <Check className="w-4 h-4 text-[var(--status-ok)]" />
                  ) : (
                    <Download className="w-4 h-4 text-[var(--accent-primary)]" />
                  )}
                  <span>
                    {downloadedZip
                      ? 'Kit v1.0 .zip descargado'
                      : 'Descargar Kit Windows + Android + iOS (.zip)'}
                  </span>
                </button>

                <PWAInstallButton compact />
              </div>

              <p className="text-xs text-[var(--text-muted)]">
                Al presionar <strong>Siguiente</strong> podrás iniciar sesión o crear tu cuenta y desbloquear tu sucursal.
              </p>
            </div>

            {/* Right column: Editorial photography focal anchor */}
            <div className="lg:col-span-6 space-y-3">
              <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <img
                  src={heroCoffeeImg}
                  alt="Barra de café de especialidad de Cafe Bizu"
                  className="w-full aspect-[4/3] object-cover block"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] px-1">
                <span>Turno 1 Matutino · Turno 2 Vespertino</span>
                <span>Tickets 58mm / 80mm · Exportación .txt editable</span>
              </div>
            </div>
          </section>

          {/* Architectural hairline feature strip — zero pills, zero nested boxes */}
          <section className="pt-8 border-t border-[var(--border-subtle)] grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                01. Dos turnos, cero errores de cuadre
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Registra fondo inicial, ventas en efectivo y tarjeta, reposiciones, compras con foto y arqueo final con vista de cuaderno lista para capturar y enviar.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                02. Base de datos local y archivo .txt editable
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Guarda tus registros en la PC para trabajar sin interrupciones y genera un archivo <code>BizuApp-BaseDeDatos.txt</code> que puedes abrir, editar y sincronizar cuando quieras.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                03. Enlazado entre Windows y Android
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Cada sucursal cuenta con su propia contraseña cifrada. Descarga el kit .zip para instalar en tu PC y enlazar tu celular Android a la misma caja en tiempo real.
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* Quiet editorial footer */}
      <footer className="border-t border-[var(--border-subtle)] py-4 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>Cafe Bizu · BizuApp</span>
          <span>Windows · Android · Sincronización en tiempo real</span>
        </div>
      </footer>
    </div>
  );
}
