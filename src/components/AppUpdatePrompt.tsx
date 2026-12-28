import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import {
  CURRENT_APP_VERSION,
  cancelDesktopUpdateDownload,
  openGithubReleaseManually,
  subscribeToDesktopUpdateProgress,
  type AppUpdateDownloadProgress,
  type AppUpdateInfo,
  type ApplyAppUpdateResult,
  type RuntimePlatform,
} from '../utils/appUpdater';

interface AppUpdatePromptProps {
  updateInfo: AppUpdateInfo | null;
  platform: RuntimePlatform;
  onConfirmUpdate: () => Promise<ApplyAppUpdateResult | void>;
  onDismiss: () => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AppUpdatePrompt: React.FC<AppUpdatePromptProps> = ({
  updateInfo,
  platform,
  onConfirmUpdate,
  onDismiss,
}) => {
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<AppUpdateDownloadProgress | null>(null);
  const [errorResult, setErrorResult] = useState<{ message: string; releaseUrl?: string } | null>(
    null,
  );

  useEffect(() => {
    return subscribeToDesktopUpdateProgress((next) => {
      setProgress(next);
      if (next.phase === 'error') {
        setUpdating(false);
      } else if (next.phase === 'cancelled') {
        setUpdating(false);
      }
    });
  }, []);

  if (!updateInfo || !updateInfo.available) return null;

  const isNativeWindowsAutoInstall =
    platform === 'Windows .exe' && Boolean(window.bizuDesktop?.downloadAndInstallUpdate);

  const isActiveProgress =
    progress &&
    (progress.phase === 'checking' ||
      progress.phase === 'downloading' ||
      progress.phase === 'verifying' ||
      progress.phase === 'installing');

  const handleApply = async () => {
    if (updating) return;
    setErrorResult(null);
    setUpdating(true);
    try {
      const res = await onConfirmUpdate();
      if (res && !res.ok && res.code !== 'CANCELLED') {
        setErrorResult({
          message: res.message || 'No se pudo completar la actualización automática.',
          releaseUrl: res.releaseUrl || updateInfo.releaseUrl,
        });
      }
    } catch (err) {
      setErrorResult({
        message: err instanceof Error ? err.message : 'No se pudo descargar la actualización.',
        releaseUrl: updateInfo.releaseUrl,
      });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Nueva actualización de POS & Data disponible"
      className="no-print fixed bottom-4 left-3 sm:left-5 z-50 w-[min(390px,calc(100vw-24px))] bizu-card border-2 border-[var(--accent-primary)] shadow-2xl p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
              Actualización disponible
            </h3>
            <span className="tabular-nums text-xs font-medium text-[var(--accent-secondary)]">
              v{updateInfo.remoteVersion}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Hay una versión más reciente para tu{' '}
            <strong className="text-[var(--text-primary)]">{platform}</strong> (actual: v
            {CURRENT_APP_VERSION}).
          </p>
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

      {isActiveProgress && progress && (
        <div className="space-y-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-[var(--text-primary)] truncate">
              {progress.message}
            </span>
            {progress.totalBytes > 0 ? (
              <span className="tabular-nums text-[var(--text-muted)] shrink-0">
                {formatMb(progress.receivedBytes)} / {formatMb(progress.totalBytes)}
              </span>
            ) : progress.receivedBytes > 0 ? (
              <span className="tabular-nums text-[var(--text-muted)] shrink-0">
                {formatMb(progress.receivedBytes)}
              </span>
            ) : null}
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all duration-150"
              style={{
                width: `${
                  progress.phase === 'checking'
                    ? 12
                    : Math.max(4, Math.min(100, progress.percent || 10))
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {errorResult && (
        <div className="rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] p-2.5 space-y-2 text-xs text-[var(--status-danger)]">
          <p className="leading-snug">{errorResult.message}</p>
          {errorResult.releaseUrl && (
            <button
              type="button"
              onClick={() => void openGithubReleaseManually(errorResult.releaseUrl)}
              className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Abrir descarga manual en GitHub</span>
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleApply()}
          disabled={updating}
          className="bizu-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
        >
          {updating ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>
            {updating
              ? progress?.phase === 'installing'
                ? 'Iniciando instalador...'
                : progress?.phase === 'verifying'
                  ? 'Verificando...'
                  : 'Descargando...'
              : isNativeWindowsAutoInstall
                ? 'Descargar e instalar ahora'
                : platform === 'Android APK' &&
                    (updateInfo.source === 'github-release' ||
                      updateInfo.source === 'github-manifest')
                  ? 'Descargar actualización'
                  : 'Actualizar ahora'}
          </span>
        </button>
        {updating && progress?.phase === 'downloading' ? (
          <button
            type="button"
            onClick={() => void cancelDesktopUpdateDownload()}
            className="bizu-btn-secondary px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Cancelar
          </button>
        ) : (
          <button
            type="button"
            onClick={onDismiss}
            disabled={updating}
            className="bizu-btn-secondary px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
          >
            Más tarde
          </button>
        )}
      </div>
    </div>
  );
};
