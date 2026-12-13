import { useEffect, useState } from 'react';

type ScreenLockStatus = 'pending' | 'active' | 'released' | 'failed';

export function useCookingScreenLock() {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<ScreenLockStatus>('pending');
  const wakeLock = typeof navigator === 'undefined' ? undefined : navigator.wakeLock;

  useEffect(() => {
    if (!enabled || !wakeLock) return;
    const manager = wakeLock;
    let disposed = false;
    let pending = false;
    let lock: WakeLockSentinel | undefined;

    async function syncScreenLock() {
      if (document.visibilityState !== 'visible') {
        void lock?.release();
        return;
      }
      if (pending || (lock && !lock.released)) return;
      pending = true;
      try {
        const next = await manager.request('screen');
        if (disposed || document.visibilityState !== 'visible') {
          await next.release();
          return;
        }
        lock = next;
        setStatus('active');
        next.addEventListener('release', () => {
          if (!disposed && lock === next) setStatus('released');
        }, { once: true });
      } catch {
        if (!disposed) setStatus('failed');
      } finally {
        pending = false;
      }
    }

    document.addEventListener('visibilitychange', syncScreenLock);
    void syncScreenLock();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', syncScreenLock);
      void lock?.release();
    };
  }, [enabled, wakeLock]);

  function toggle() {
    setStatus('pending');
    setEnabled((current) => !current);
  }

  function release() {
    setStatus('pending');
    setEnabled(false);
  }

  return { supported: Boolean(wakeLock), enabled, status, toggle, release };
}
