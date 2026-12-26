import { CheckCircle2, Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: Props) {
  const { canInstall, isInstalled, triggerInstall } = usePWAInstall();

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs font-medium text-[var(--status-ok)]">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>POS &amp; Data instalada en este dispositivo</span>
      </div>
    );
  }

  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      className={
        compact
          ? 'bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer'
          : 'bizu-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer'
      }
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{compact ? 'Instalar App' : 'Instalar POS & Data (PC / Android)'}</span>
    </button>
  );
}
