import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { changeCookbook, restoreCookbook, type Cookbook, type CookbookAction } from '@/src/lib/cookbook';
import { useStoredUserState } from '@/src/context/useStoredUserState';

const schema = { key: 'smakota-cookbook', version: 1, versions: [1], restore: restoreCookbook };
const CookbookContext = createContext<{ cookbook: Cookbook; editCookbook: (action: CookbookAction) => void } | null>(null);

export function CookbookProvider({ children }: { children: ReactNode }) {
  const [cookbook, update] = useStoredUserState(schema);
  const editCookbook = useCallback((action: CookbookAction) => {
    void update((previous) => changeCookbook(previous, action));
  }, [update]);

  const value = useMemo(() => ({ cookbook, editCookbook }), [cookbook, editCookbook]);
  return <CookbookContext.Provider value={value}>{children}</CookbookContext.Provider>;
}

export function useCookbook() {
  const context = useContext(CookbookContext);
  if (!context) throw new Error('useCookbook requires CookbookProvider.');
  return context;
}
