import { PantryLotsDialog } from '@/src/components/pantry/PantryLotsDialog';
import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Ellipsis, Plus, Refrigerator } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { getIngredient } from '@/src/data/ingredients';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizePantryItem } from '@/src/data/translations';
import { PantryAddDialog } from '@/src/components/pantry/PantryAddDialog';
import { PantryStockDialog } from '@/src/components/pantry/PantryStockDialog';
import { PantryStockGroups } from '@/src/components/pantry/PantryStockGroups';
import { UnmatchedPantryStock } from '@/src/components/pantry/UnmatchedPantryStock';
import { Button } from '@/src/components/ui/button';
import { PantryClearDialog } from '@/src/components/pantry/PantryClearDialog';
import { groupPantryItems } from '@/src/lib/pantryCatalog';
import type { HomePantryCategoryId } from '@/src/types/supermarket';

interface HomePantryStepProps {
  onBack: () => void;
  onNext: (usePantry: boolean) => void;
}

export function HomePantryStep({ onBack, onNext }: HomePantryStepProps) {
  const { language, t } = useSettings();
  const { usePantryForPlan } = usePlanner();
  const { pantryStock, pantryLots, pantryDay, pantryLotGroups, unmatchedPantryStock, setPantryStock } = useCart();
  const [collapsed, setCollapsed] = useState<HomePantryCategoryId[]>([]);
  const [clarifying, setClarifying] = useState(false);
  const [adding, setAdding] = useState(false);
  const [lotProduct, setLotProduct] = useState<{ id: string; label: string; startAdding?: boolean }>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);

  const stocked = useMemo(() => HOME_PANTRY_ITEMS.filter(({ id }) => Object.hasOwn(pantryStock, id)), [pantryStock]);
  const unknown = useMemo(() => stocked.filter(({ id }) => pantryStock[id].quantity === null), [stocked, pantryStock]);
  const reviewCount = unknown.length + unmatchedPantryStock.length;
  const showingUnknown = clarifying && reviewCount > 0;
  const groups = useMemo(() => groupPantryItems(showingUnknown ? unknown : stocked, language),
    [showingUnknown, unknown, stocked, language]);
  const editingItem = getIngredient(editingId ?? undefined);
  const editingStock = editingId ? pantryStock[editingId] : undefined;

  function restoreFocus() {
    const trigger = dialogTrigger.current;
    (trigger?.isConnected && trigger.getClientRects().length ? trigger : addButton.current)?.focus();
  }

  function openAdd(trigger: HTMLButtonElement) {
    dialogTrigger.current = trigger;
    setAnnouncement('');
    setAdding(true);
  }

  async function remove(id: string) {
    await setPantryStock(id, null);
    setAnnouncement(t('Продукт видалено із запасів.', 'Ingredient removed from your pantry.'));
    addButton.current?.focus();
  }

  return (
    <div className="mt-4 space-y-4 sm:mt-7 sm:space-y-5">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-semibold leading-tight sm:text-2xl">
            {t('Твої продукти вдома', 'Your pantry at home')}
          </h2>
          {(stocked.length > 0 || unmatchedPantryStock.length > 0) && (
            <details ref={menu} className="relative z-10">
              <summary className="grid size-11 cursor-pointer list-none place-items-center rounded-xl border border-[#D2DDD4] focus-visible:outline-2 focus-visible:outline-[#568362] dark:border-[#3A4B3E] [&::-webkit-details-marker]:hidden"
                aria-label={t('Інші дії із запасами', 'More pantry actions')}>
                <Ellipsis className="size-5" aria-hidden="true" />
              </summary>
              <div className="absolute right-0 top-full mt-1.5 min-w-40 rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] p-1 shadow-lg dark:border-[#3A4B3E] dark:bg-[#181F1A]">
                <Button type="button" variant="ghost" className="w-full justify-start px-3 text-[#8E4234] dark:text-[#F0A698]" aria-haspopup="dialog"
                  onClick={() => {
                    const details = menu.current;
                    dialogTrigger.current = details?.querySelector('summary') ?? null;
                    if (details) details.open = false;
                    setClearing(true);
                  }}>
                  {t('Очистити все', 'Clear all')}
                </Button>
              </div>
            </details>
          )}
        </div>

        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-[#EDF4EE]/70 p-2.5 dark:bg-[#202A22] sm:max-w-xl sm:px-4">
          {[
            [t('Усього продуктів', 'Total ingredients'), stocked.length],
            [t('Кількість вказано', 'With quantities'), stocked.length - unknown.length],
            [t('Потребують уточнення', 'To review'), reviewCount],
          ].map(([label, count]) => (
            <div key={label} className="flex min-w-0 flex-col-reverse gap-0.5">
              <dt className="break-words text-xs leading-tight text-[#5C695F] dark:text-[#A9B8AC]">{label}</dt>
              <dd className="text-base font-semibold leading-tight tabular-nums text-[#487253] dark:text-[#9AC9A6]">{count}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-2">
          <Button ref={addButton} type="button" variant="secondary" className="px-3 sm:px-4" aria-haspopup="dialog"
            onClick={(event) => openAdd(event.currentTarget)}>
            <Plus className="size-4" aria-hidden="true" />{t('Додати продукти', 'Add ingredients')}
          </Button>
          {!!reviewCount && (
            <Button type="button" variant="outline" className="px-3 sm:px-4" aria-pressed={showingUnknown} onClick={() => {
              setClarifying(!showingUnknown);
              setCollapsed([]);
            }}>
              {showingUnknown ? t('Показати всі запаси', 'Show all ingredients') : t('Уточнити кількість', 'Confirm quantities')}
            </Button>
          )}
        </div>

        {!usePantryForPlan && <p className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
          {t('Поточне меню розраховується без домашніх запасів.', 'The current menu is calculated without using your pantry.')}
        </p>}
        <p role="status" className={announcement ? 'text-sm text-[#487253] dark:text-[#9AC9A6]' : 'sr-only'}>{announcement}</p>
      </header>

      <UnmatchedPantryStock entries={unmatchedPantryStock} />
      {groups.length > 0 && <PantryStockGroups groups={groups} pantryStock={pantryStock} collapsed={collapsed} compact
        day={pantryDay} lotGroups={pantryLotGroups} legacyActions={!pantryLots} onLots={(id, trigger) => {
          const ingredient = getIngredient(id);
          if (!ingredient) return;
          dialogTrigger.current = trigger;
          setLotProduct({ id, label: t(ingredient.label, ingredient.labelEn) });
        }}
        onToggleCategory={(id) => setCollapsed((previous) => previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id])}
        onEdit={(id, trigger) => { dialogTrigger.current = trigger; setEditingId(id); }}
        onRemove={remove} />}

      {!stocked.length && (
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-[#C2D1C5] p-3.5 dark:border-[#3A4B3E] sm:p-5">
          <Refrigerator className="size-5 shrink-0 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold">{t('У холодильнику поки порожньо', 'Your pantry is empty')}</h3>
            <p className="mt-1 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
              {t('Додайте продукти або пропустіть цей крок.', 'Add ingredients or skip this step.')}
            </p>
          </div>
        </div>
      )}

      <nav aria-label={t('Дії кроку «Продукти вдома»', 'Pantry step actions')}
        className="sticky bottom-0 z-30 -mx-4 border-t border-[#E3EAE4] bg-[#FDFCFA] px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] dark:border-[#2A372D] dark:bg-[#111612] sm:static sm:mx-0 sm:rounded-xl sm:border sm:px-4 sm:py-3">
        <div className="flex flex-wrap items-center gap-1 sm:justify-between sm:gap-3">
          <Button type="button" variant="outline" className="px-3" onClick={onBack}>
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />{t('Назад', 'Back')}
          </Button>
          <Button type="button" className="ml-auto h-auto min-h-11 min-w-0 flex-1 whitespace-normal px-2.5 py-2 leading-tight sm:flex-none sm:px-4" onClick={() => onNext(true)}>
            {t('Усе актуально — продовжити', 'Everything is up to date — continue')}
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" className="h-auto min-h-11 basis-full whitespace-normal px-1 py-1 leading-tight sm:order-1 sm:basis-auto"
            onClick={() => onNext(false)}>
            {t('Продовжити без урахування запасів', 'Continue without using pantry stock')}
          </Button>
        </div>
      </nav>

      {lotProduct && <PantryLotsDialog product={lotProduct.id} label={lotProduct.label} startAdding={lotProduct.startAdding}
        onClose={() => setLotProduct(undefined)} restoreFocus={restoreFocus} />}
      {adding && <PantryAddDialog onClose={() => setAdding(false)} restoreFocus={restoreFocus} onAdded={(count) => {
        setAdding(false);
        setClarifying(false);
        setCollapsed([]);
        setAnnouncement(count ? t(`Додано до запасів · ${count}`, `Added to your pantry · ${count}`)
          : t('Вибрані продукти вже у запасах.', 'The selected ingredients are already in your pantry.'));
      }} />}
      {editingItem && editingStock && <PantryStockDialog key={editingItem.id}
        label={localizePantryItem(editingItem, language).label} stock={editingStock}
        onChange={(stock) => setPantryStock(editingItem.id, stock)}
        onRemove={async () => { await remove(editingItem.id); setEditingId(null); }}
        onAddLot={() => {
          setLotProduct({ id: editingItem.id, label: localizePantryItem(editingItem, language).label, startAdding: true });
          setEditingId(null);
        }}
        onClose={() => setEditingId(null)} restoreFocus={restoreFocus} />}
      {clearing && <PantryClearDialog onClose={() => setClearing(false)} restoreFocus={restoreFocus} onCleared={() => {
        setClarifying(false);
        setAnnouncement(t('Домашні запаси очищено.', 'Your pantry was cleared.'));
        dialogTrigger.current = addButton.current;
        setClearing(false);
      }} />}
    </div>
  );
}
