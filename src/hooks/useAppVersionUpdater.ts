import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  checkForAppUpdate,
  CURRENT_APP_VERSION,
  detectRuntimePlatform,
  type AppUpdateInfo,
} from '../utils/appUpdater';

/**
 * Hook dedicado a detectar actualizaciones de POSData (Web, Android APK y Windows EXE)
 * al arranque, periódicamente y al volver el foco o la conexión.
 */
export function useAppVersionUpdater(appUpdatesEnabled: boolean) {
  const runtimePlatform = useMemo(() => detectRuntimePlatform(), []);
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [dismissedUpdateBuildId, setDismissedUpdateBuildId] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateCheckFeedback, setUpdateCheckFeedback] = useState<string | null>(null);

  const handleCheckForUpdates = useCallback(async (manual = false) => {
    if (manual) {
      setCheckingUpdates(true);
      setUpdateCheckFeedback(null);
    }
    try {
      const info = await checkForAppUpdate();
      if (info.available) {
        setAppUpdateInfo(info);
        if (manual) {
          setDismissedUpdateBuildId(null);
          setUpdateCheckFeedback(
            `Nueva versión v${info.remoteVersion} disponible. Puedes actualizar ahora o más tarde.`,
          );
        }
      } else if (manual) {
        setUpdateCheckFeedback(`Ya tienes la última versión instalada (v${CURRENT_APP_VERSION}).`);
      }
    } finally {
      if (manual) setCheckingUpdates(false);
    }
  }, []);

  useEffect(() => {
    if (!appUpdatesEnabled) return;
    const startupTimer = window.setTimeout(() => {
      void handleCheckForUpdates(false);
    }, 4500);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleCheckForUpdates(false);
      }
    }, 5 * 60 * 1000);
    const onFocusOrOnline = () => {
      void handleCheckForUpdates(false);
    };
    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('focus', onFocusOrOnline);
    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('focus', onFocusOrOnline);
    };
  }, [appUpdatesEnabled, handleCheckForUpdates]);

  return {
    runtimePlatform,
    appUpdateInfo,
    dismissedUpdateBuildId,
    setDismissedUpdateBuildId,
    checkingUpdates,
    updateCheckFeedback,
    handleCheckForUpdates,
  };
}
