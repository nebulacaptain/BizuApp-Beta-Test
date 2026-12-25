import React, { useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { CURRENT_APP_VERSION, type AppUpdateInfo, type RuntimePlatform } from '../utils/appUpdater';

interface AppUpdatePromptProps {
  updateInfo: AppUpdateInfo | null;
  platform: RuntimePlatform;
  onConfirmUpdate: () => Promise<void>;
  onDismiss: () => void;
}

export const AppUpdatePrompt: React.FC<AppUpdatePromptProps> = ({
  updateInfo,
  platform,
  onConfirmUpdate,
  onDismiss,
}) => {
  const [updating, setUpdating] = useState(false);

  if (!updateInfo || !updateInfo.available) return null;

  const handleApply = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      await onConfirmUpdate();
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Nueva actualización de BizuApp disponible"
      className="no-print fixed bottom-4 left-3 sm:left-5 z-50 w-[min(370px,calc(100vw-24px))] bizu-card border-2 border-[var(--accent-primary)] shadow-2xl p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-bold text-[var(--text-primary)] leading-tight">
                Nueva actualización disponible
              </h3>
              <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary)]/40">
                v{updateInfo.remoteVersion}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              Hay una versión más reciente lista para tu{' '}
              <strong className="text-[var(--text-primary)]">{platform}</strong> (actual: v
              {CURRENT_APP_VERSION}). ¿Deseas actualizar ahora?
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          disabled={updating}
          className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 disabled:opacity-50"
          aria-label="Cerrar aviso de actualización"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleApply()}
          disabled={updating}
          className="bizu-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
          <span>{updating ? 'Actualizando...' : 'Actualizar ahora'}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={updating}
          className="bizu-btn-secondary px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
        >
          Más tarde
        </button>
      </div>
    </div>
  );
};
