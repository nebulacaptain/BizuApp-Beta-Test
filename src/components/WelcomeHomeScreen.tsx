import { useState } from 'react';
import { Check, Download, Smartphone } from 'lucide-react';
import heroPosImg from '../assets/images/pos_and_data_hero_1798316106801.jpg';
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
          <div className="flex items-center gap-2.5 min-w-0">
            <BizuBrandMark className="w-9 h-9 text-[var(--text-primary)] shrink-0" />
            <span className="font-brand-cyber text-base sm:text-lg text-[var(--text-primary)] whitespace-nowrap">
              POS &amp; Data
            </span>
          </div>

          <div className="flex items-center gap-4 sm:gap-6 shrink-0">
            <button
              type="button"
              onClick={handleDownloadKit}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap cursor-pointer"
            >
              {downloadedZip ? <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" /> : <Download className="w-3.5 h-3.5" />}
              <span>{downloadedZip ? 'Kit .zip descargado' : 'Descargar kit PC y móvil'}</span>
            </button>
            <button
              type="button"
              onClick={onContinueToLogin}
              className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] underline-offset-4 hover:underline transition-colors whitespace-nowrap cursor-pointer"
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
            {/* Left column: Clear hierarchy & single primary + secondary CTA */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-4">
                <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight leading-[1.08] text-[var(--text-primary)]">
                  Tu corte diario de caja, claro desde el primer turno
                </h1>
                <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-xl">
                  Registra ventas, entradas, retiros, inventario e impresión térmica en POS &amp; Data con sincronización entre Windows y celular.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onContinueToLogin}
                  className="bizu-btn-primary inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  Iniciar sesión
                </button>

                <button
                  type="button"
                  onClick={handleDownloadKit}
                  className="bizu-btn-secondary inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {downloadedZip ? (
                    <Check className="w-4 h-4 text-[var(--status-ok)]" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {downloadedZip
                      ? 'Kit .zip descargado'
                      : 'Descargar kit Windows y móvil (.zip)'}
                  </span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <img
                  src={heroPosImg}
                  alt="Estación de punto de venta POS & Data"
                  className="w-full aspect-[4/3] object-cover block"
                />
              </div>
            </div>
          </section>

          <section className="pt-8 border-t border-[var(--border-subtle)] grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <h2 className="font-display text-sm font-medium text-[var(--text-primary)]">
                Dos turnos, cuadre exacto
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Registra fondo inicial, ventas por forma de pago, gastos con comprobante y arqueo final con vista de cuaderno.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-sm font-medium text-[var(--text-primary)]">
                Respaldo local y archivo .txt
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Trabaja sin interrupciones en PC y sincroniza un archivo <code>POSData-BaseDeDatos.txt</code> editable cuando lo necesites.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-sm font-medium text-[var(--text-primary)]">
                Acceso por sucursal
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Cada sucursal protege su caja con contraseña independiente y se vincula entre Windows, Android e iOS.
              </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-[var(--border-subtle)] py-4 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <span>POS &amp; Data · Punto de Venta y Control Operativo</span>
          <PWAInstallButton compact />
        </div>
      </footer>
    </div>
  );
}
