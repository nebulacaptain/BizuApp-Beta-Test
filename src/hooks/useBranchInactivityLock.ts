import { useEffect, useRef } from 'react';

interface UseBranchInactivityLockParams {
  unlockedBranchId: string | null;
  autoLockMinutes: number;
  onCountdownChange: (secondsLeft: number | null) => void;
  onTriggerLock: (minutes: number) => void;
}

/**
 * Supervisa la inactividad del operador en la sucursal desbloqueada y dispara
 * una cuenta regresiva de aviso de 20 segundos antes de bloquear automáticamente.
 */
export function useBranchInactivityLock({
  unlockedBranchId,
  autoLockMinutes,
  onCountdownChange,
  onTriggerLock,
}: UseBranchInactivityLockParams): void {
  const onCountdownRef = useRef(onCountdownChange);
  const onTriggerLockRef = useRef(onTriggerLock);
  onCountdownRef.current = onCountdownChange;
  onTriggerLockRef.current = onTriggerLock;

  useEffect(() => {
    if (!unlockedBranchId || !autoLockMinutes || autoLockMinutes <= 0) {
      onCountdownRef.current(null);
      return;
    }

    const totalMs = autoLockMinutes * 60 * 1000;
    const warnMs = 20_000;
    let lastActivityAt = Date.now();
    let lastThrottle = 0;

    const markActivity = () => {
      const now = Date.now();
      if (now - lastThrottle < 1000) return;
      lastThrottle = now;
      lastActivityAt = now;
      onCountdownRef.current(null);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));

    const intervalId = window.setInterval(() => {
      const remainingMs = totalMs - (Date.now() - lastActivityAt);
      if (remainingMs <= 0) {
        onCountdownRef.current(null);
        onTriggerLockRef.current(autoLockMinutes);
      } else if (remainingMs <= warnMs) {
        onCountdownRef.current(Math.ceil(remainingMs / 1000));
      } else {
        onCountdownRef.current(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
    };
  }, [unlockedBranchId, autoLockMinutes]);
}
