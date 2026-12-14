import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Refrigerator } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizePantryItem } from '@/src/data/translations';
import {
  confirmStockPurchase, isStockPurchaseConfirmed, readStockConfirmations, STOCK_CONFIRMATIONS_KEY, unknownStockSignature,
  writeStockConfirmations, type StockConfirmations,
} from '@/src/lib/shoppingStockStatus';
import { cn } from '@/src/lib/utils';

const PantryLotsDialog = lazy(() => import('@/src/components/pantry/PantryLotsDialog').then(({ PantryLotsDialog: Dialog }) => ({ default: Dialog })));

type StockActions = {
  confirmations: StockConfirmations;
  confirm: (pantryId: string, signature: string) => void;
  editLots: (pantryId: string, label: string, opener: HTMLElement | null) => void;
};
const StockContext = createContext<StockActions>({ confirmations: {}, confirm: () => {}, editLots: () => {} });

/**
 * Device-local confirmations: they never change stock, the calculation or synced data.
 * The lot editor lives here, not in the line: once the amount is given, the line may leave the list.
 */
export function StockConfirmationsProvider({ children }: { children: ReactNode }) {
  const { keyFor, storage } = useUserDataScope();
  const key = keyFor(STOCK_CONFIRMATIONS_KEY);
  const readStored = useCallback(() => {
    const result = storage.read(key);
    return readStockConfirmations(result.ok ? result.value : null);
  }, [key, storage]);
  const [state, setState] = useState(() => ({ key, value: readStored() }));
  const [editing, setEditing] = useState<{ pantryId: string; label: string; opener: HTMLElement | null }>();
  const confirmations = state.key === key ? state.value : readStored();
  const confirm = useCallback((pantryId: string, signature: string) => {
    setState((previous) => {
      const next = confirmStockPurchase(previous.key === key ? previous.value : {}, pantryId, signature);
      storage.write(key, writeStockConfirmations(next));
      return { key, value: next };
    });
  }, [key, storage]);
  const editLots = useCallback((pantryId: string, label: string, opener: HTMLElement | null) => setEditing({ pantryId, label, opener }), []);
  const value = useMemo(() => ({ confirmations, confirm, editLots }), [confirmations, confirm, editLots]);
  return <StockContext.Provider value={value}>
    {children}
    {editing && <Suspense fallback={null}>
      <PantryLotsDialog product={editing.pantryId} label={editing.label} onClose={() => setEditing(undefined)}
        restoreFocus={() => { if (editing.opener?.isConnected) editing.opener.focus(); }} />
    </Suspense>}
  </StockContext.Provider>;
}

/**
 * «Є вдома, кількість не вказана»: the line still buys the full amount, and the person sees that home stock was
 * considered. One tap opens the existing lot editor to give the remaining amount; another confirms the purchase.
 */
export function PantryStockStatus({ pantryId, compact = false }: { pantryId: string; compact?: boolean }) {
  const { language, t } = useSettings();
  const { pantryLotGroups } = useCart();
  const { confirmations, confirm, editLots } = useContext(StockContext);
  // In store mode the two actions sit behind the status itself, so the line stays short.
  const [actions, setActions] = useState(!compact);
  const opener = useRef<HTMLButtonElement>(null);
  const signature = unknownStockSignature(pantryLotGroups.get(pantryId));
  const item = HOME_PANTRY_ITEMS.find(({ id }) => id === pantryId);
  if (!signature || !item) return null;
  const label = localizePantryItem(item, language).label;
  const confirmed = isStockPurchaseConfirmed(confirmations, pantryId, signature);
  const text = confirmed ? t('Є вдома, кількість не вказана · купівлю підтверджено', 'At home, amount not given · purchase confirmed')
    : t('Є вдома, кількість не вказана', 'At home, amount not given');
  const chip = 'inline-flex items-center gap-1.5 rounded-lg bg-[#FFF4DF] px-2 py-1 font-medium text-[#6B4A12] dark:bg-[#3A2F1B] dark:text-[#F2D29B]';
  const icon = <Refrigerator className="size-3.5 shrink-0" aria-hidden="true" />;
  const action = 'inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2.5 text-xs font-semibold text-[#3F6A4B] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#9AC9A6]';

  return <div className={cn('flex flex-wrap items-center gap-x-1 text-xs', compact ? 'ml-11' : 'ml-9')}>
    {compact && !confirmed
      ? <button type="button" aria-expanded={actions} onClick={() => setActions(!actions)}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
        <span className={chip}>{icon}{text}
          <ChevronDown className={cn('size-3.5 transition-transform motion-reduce:transition-none', actions && 'rotate-180')} aria-hidden="true" /></span>
      </button>
      : <p className={chip}>{icon}{text}</p>}
    {!confirmed && actions && <>
      <button ref={opener} type="button" className={action} onClick={() => editLots(pantryId, label, opener.current)}
        aria-label={t(`Вказати залишок · ${label}`, `Enter what is left · ${label}`)}>
        {t('Вказати залишок', 'Enter what is left')}
      </button>
      <button type="button" className={action} onClick={() => confirm(pantryId, signature)}
        aria-label={t(`Так, потрібно купити · ${label}`, `Yes, buy it · ${label}`)}>
        {t('Так, потрібно купити', 'Yes, buy it')}
      </button>
    </>}
  </div>;
}
