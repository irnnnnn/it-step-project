import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { accountStorageKey, isAccountStorageKey } from '@/src/lib/firebase/accountStorage';

const guest = {
  keyFor: (key: string) => key,
  ownsKey: (key: string) => !isAccountStorageKey(key),
};
const Scope = createContext(guest);

export function UserDataScope({ uid, children }: { uid?: string; children: ReactNode }) {
  const scope = useMemo(() => uid ? {
    keyFor: (key: string) => accountStorageKey(uid, key),
    ownsKey: (key: string) => isAccountStorageKey(key, uid),
  } : guest, [uid]);
  return <Scope.Provider value={scope} key={uid ? `account:${uid}` : 'guest'}>{children}</Scope.Provider>;
}

export function useUserDataScope() {
  return useContext(Scope);
}
