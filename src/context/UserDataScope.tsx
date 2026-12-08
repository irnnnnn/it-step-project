import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { accountStorageKey, accountStorageLocalKey, isAccountStorageKey } from '@/src/lib/firebase/accountStorage';
import { getFirebaseServices } from '@/src/lib/firebase/client';
import type { CloudSync } from '@/src/lib/firebase/cloudSync';
import { userStorage, type UserStorage } from '@/src/lib/localStorage';
import { useSettings } from './SettingsContext';

interface DataScope {
  keyFor: (key: string) => string;
  ownsKey: (key: string) => boolean;
  storage: UserStorage;
  cloud?: CloudSync;
}

const guest: DataScope = {
  keyFor: (key: string) => key,
  ownsKey: (key: string) => !isAccountStorageKey(key),
  storage: userStorage,
};
const Scope = createContext(guest);

function AccountDataScope({ uid, children }: { uid: string; children: ReactNode }) {
  const [cloud, setCloud] = useState<CloudSync>();
  const [loaded, setLoaded] = useState(false);
  const { t, bindAccountSettings } = useSettings();
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    void Promise.all([getFirebaseServices(), import('@/src/lib/firebase/cloudSync')]).then(([connection, { CloudSync }]) => {
      if (!active || connection.status !== 'ready' || connection.services.auth.currentUser?.uid !== uid) return;
      const synchronizer = new CloudSync(uid, connection.services);
      stop = synchronizer.start();
      setCloud(synchronizer);
    }).catch(() => {}).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; stop?.(); };
  }, [uid]);

  useEffect(() => cloud ? bindAccountSettings(cloud) : undefined, [cloud, bindAccountSettings]);
  const scope = useMemo<DataScope>(() => {
    return {
      keyFor: (key) => accountStorageKey(uid, key),
      ownsKey: (key) => isAccountStorageKey(key, uid),
      storage: cloud ? {
        read: (key) => {
          const logical = accountStorageLocalKey(uid, key);
          return logical ? cloud.storage.read(logical) : { ok: false };
        },
        write: (key, value) => {
          const logical = accountStorageLocalKey(uid, key);
          return logical !== null && cloud.storage.write(logical, value);
        },
      } : userStorage,
      cloud,
    };
  }, [uid, cloud]);

  if (!loaded) return <div className="min-h-screen bg-background px-4 py-10 text-muted-foreground" role="status">
    {t('Завантажуємо ваші збережені дані…', 'Loading your saved data…')}
  </div>;
  return <Scope.Provider value={scope}>{children}</Scope.Provider>;
}

export function UserDataScope({ uid, children }: { uid?: string; children: ReactNode }) {
  return uid ? <AccountDataScope key={uid} uid={uid}>{children}</AccountDataScope>
    : <Scope.Provider value={guest}>{children}</Scope.Provider>;
}

export function useUserDataScope() {
  return useContext(Scope);
}
