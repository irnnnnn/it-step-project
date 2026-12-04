import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { changeCookbook, restoreCookbook, type Cookbook, type CookbookAction } from '@/src/lib/cookbook';
import { isCompatibleStoredState, readLocalValue, readStoredState, writeLocalValue } from '@/src/lib/localStorage';

const storageKey = 'smakota-cookbook';
const version = 1;
const CookbookContext = createContext<{ cookbook: Cookbook; editCookbook: (action: CookbookAction) => void } | null>(null);

function loadCookbook() {
  return restoreCookbook(readStoredState(storageKey, [version]));
}

export function CookbookProvider({ children }: { children: ReactNode }) {
  const [cookbook, setCookbook] = useState(loadCookbook);
  const editCookbook = useCallback((action: CookbookAction) =>
    setCookbook((previous) => changeCookbook(previous, action)), []);

  const initial = useRef(cookbook);
  useEffect(() => {
    const raw = readLocalValue(storageKey);
    if (cookbook === initial.current || !isCompatibleStoredState(raw, [version])) return;
    const snapshot = JSON.stringify({ version, data: cookbook });
    if (raw !== snapshot) writeLocalValue(storageKey, snapshot);
  }, [cookbook]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setCookbook(loadCookbook());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const value = useMemo(() => ({ cookbook, editCookbook }), [cookbook, editCookbook]);
  return <CookbookContext.Provider value={value}>{children}</CookbookContext.Provider>;
}

export function useCookbook() {
  const context = useContext(CookbookContext);
  if (!context) throw new Error('useCookbook requires CookbookProvider.');
  return context;
}
