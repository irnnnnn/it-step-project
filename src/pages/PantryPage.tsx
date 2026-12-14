import { formatPantryLotTotals, summarizePantryLots } from '@/src/lib/pantryLots';
import { PantryLotsDialog } from '@/src/components/pantry/PantryLotsDialog';
import { isPantryExpired } from '@/src/lib/pantryDetails';
import { AssistantLink } from '@/src/components/assistant/AssistantLink';
import { formatPantryQuantity, PANTRY_UNITS } from '@/src/data/pantryStock';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { PantryDetailsDialog } from '@/src/components/pantry/PantryDetailsDialog';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Camera, CookingPot, Plus, Refrigerator, ScanLine,
} from 'lucide-react';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { localizePantryItem } from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { PantryClearDialog } from '@/src/components/pantry/PantryClearDialog';
import { PantryAddDialog } from '@/src/components/pantry/PantryAddDialog';
import { PantrySearch } from '@/src/components/pantry/PantrySearch';
import { PantryStockDialog } from '@/src/components/pantry/PantryStockDialog';
import { groupPantryItems, searchPantryItems } from '@/src/lib/pantryCatalog';
import { createRecipeMatcher, getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { getCatalogRestrictions } from '@/src/lib/recipeCatalog';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

import { PantryStockGroups } from '@/src/components/pantry/PantryStockGroups';
import { UnmatchedPantryStock } from '@/src/components/pantry/UnmatchedPantryStock';
import { UseFirstPanel } from '@/src/components/pantry/UseFirstPanel';
import { PreparedDishesSection } from '@/src/components/pantry/PreparedDishesSection';
import { PreparedDishDialog, type PreparedDishDialogMode } from '@/src/components/pantry/PreparedDishDialog';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { useCookbook } from '@/src/context/CookbookContext';
import { getUseFirstItems } from '@/src/lib/useFirst';
import { preparedDishTitle, type PreparedDish, type PreparedUseKind } from '@/src/lib/preparedDishes';

// The scanner (receipt parser, catalog matcher and the OCR loader) is only downloaded when opened.
// Photo recognition (image preparation and the review screen) is also downloaded only when opened.
const PhotoRecognitionDialog = lazy(() => import('@/src/components/pantry/PhotoRecognitionDialog').then((module) => ({ default: module.PhotoRecognitionDialog })));
const ReceiptScannerDialog = lazy(() => import('@/src/components/pantry/ReceiptScannerDialog').then((module) => ({ default: module.ReceiptScannerDialog })));

export function PantryPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const { pantryStock, pantryDetails, pantryDay, pantryLots, pantryLotGroups, usableStock, currentPantry, setPantryDetails, unmatchedPantryStock, setPantryStock,
    preparedDishes, preparedUses, undoPreparedUse } = useCart();
  const { personalCatalog } = useCookbook();
  const [dishDialog, setDishDialog] = useState<PreparedDishDialogMode>();
  const [recipeId, setRecipeId] = useState<string>();
  const [lastUse, setLastUse] = useState<{ id: string; kind: PreparedUseKind; servings: number; title: string }>();
  const recipes = useMemo(() => new Map([...PLANNER_RECIPES.map((recipe) => [recipe.id, recipe] as const), ...personalCatalog]), [personalCatalog]);
  const dishTitle = (dish: PreparedDish) => preparedDishTitle(dish, recipes, language) || t('Готова страва', 'Prepared dish');
  const useFirst = useMemo(() => getUseFirstItems(pantryLotGroups, preparedDishes, preparedUses, pantryDay),
    [pantryLotGroups, preparedDishes, preparedUses, pantryDay]);
  const { recipeRestrictions, recipeSubstitutions } = usePlanner();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<HomePantryCategoryId[]>([]);
  const [searchCollapsed, setSearchCollapsed] = useState<HomePantryCategoryId[]>([]);
  const [adding, setAdding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [photographing, setPhotographing] = useState(false);
  const [photoCount, setPhotoCount] = useState<number | null>(null);
  const [receiptCount, setReceiptCount] = useState<number | null>(null);
  const [addedCount, setAddedCount] = useState<number | null>(null);
  const [lotProduct, setLotProduct] = useState<{ id: string; label: string; startAdding?: boolean }>();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const emptyActions = useRef<HTMLDivElement>(null);
  const dialogTrigger = useRef<HTMLButtonElement | null>(null);
  const editingItem = editingId ? HOME_PANTRY_ITEMS.find(({ id }) => id === editingId) : undefined;
  const editingStock = editingId ? pantryStock[editingId] : undefined;

  const stocked = useMemo(() => HOME_PANTRY_ITEMS.filter(({ id }) => Object.hasOwn(pantryStock, id)), [pantryStock]);
  const groups = useMemo(() => groupPantryItems(searchPantryItems(searchQuery, stocked), language), [stocked, searchQuery, language]);
  const searching = searchQuery.trim().length > 0;
  const custom = Object.entries(pantryDetails).filter(([, item]) => !item.ingredientId);
  const visibleCustom = custom.filter(([, item]) => item.name?.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()));
  const collapsedGroups = searching ? searchCollapsed : collapsed;
  const matchingRecipesCount = useMemo(() => {
    const available = usableStock;
    if (!Object.keys(available).length) return 0;
    const matchRecipe = createRecipeMatcher(available, null, currentPantry);
    const restrictions = getCatalogRestrictions(recipeRestrictions, false);
    return PLANNER_RECIPES.filter((recipe) => {
      const compatible = getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], restrictions), restrictions);
      return compatible && matchRecipe(compatible, compatible.baseServings).coverage > 0;
    }).length;
  }, [usableStock, currentPantry, recipeRestrictions, recipeSubstitutions]);

  function openAdd(trigger: HTMLButtonElement) {
    dialogTrigger.current = trigger;
    setAddedCount(null);
    setAdding(true);
  }

  function restoreFocus() {
    const trigger = dialogTrigger.current;
    (trigger?.isConnected ? trigger : addButton.current)?.focus({ preventScroll: true });
  }

  async function remove(id: string) {
    await setPantryStock(id, null);
    setAddedCount(null);
    addButton.current?.focus();
  }

  function updateSearch(query: string) {
    setSearchQuery(query);
    setSearchCollapsed([]);
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <header className="flex flex-col justify-between gap-5 border-b border-[#E3EAE4] pb-6 dark:border-[#2A372D] lg:flex-row lg:items-end">
        <div className="min-w-0">
          <button type="button" onClick={() => onNavigate('/')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-[#5C695F] hover:text-[#568362] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#A9B8AC] dark:hover:text-[#82B38E]">
            <ArrowLeft className="size-4" aria-hidden="true" />{t('На головну', 'Back to Home')}
          </button>
          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('Мої продукти вдома', 'My Home Pantry')}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button ref={addButton} type="button" aria-haspopup="dialog" onClick={(event) => openAdd(event.currentTarget)}>
            <Plus className="size-4" aria-hidden="true" />{t('Додати продукти', 'Add ingredients')}
          </Button>
          <Button type="button" variant="outline" aria-haspopup="dialog" onClick={(event) => {
            dialogTrigger.current = event.currentTarget;
            setReceiptCount(null);
            setPhotoCount(null);
            setAddedCount(null);
            setPhotographing(true);
          }}>
            <Camera className="size-4" aria-hidden="true" />{t('Продукти з фото', 'Groceries from photos')}
          </Button>
          <Button type="button" variant="outline" aria-haspopup="dialog" onClick={(event) => {
            dialogTrigger.current = event.currentTarget;
            setReceiptCount(null);
            setScanning(true);
          }}>
            <ScanLine className="size-4" aria-hidden="true" />{t('Сканувати чек', 'Scan a receipt')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => {
            if (stocked.length || custom.length) onNavigate('/recipes');
            else emptyActions.current?.focus();
          }}>
            <CookingPot className="size-4" aria-hidden="true" />{t('Що можна приготувати?', 'What can I cook?')}
          </Button>
        </div>
      </header>
      <AssistantLink intent="ideas">{t("Запитати, що приготувати з моїх продуктів", "Ask what to cook with my ingredients")}</AssistantLink>

      {addedCount !== null && <p role="status" className="mt-4 rounded-xl bg-[#EDF4EE] px-4 py-2.5 text-sm font-medium text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]">
        {addedCount ? <>{t('Додано до запасів ·', 'Added to your pantry ·')} {addedCount}</>
          : t('Вибрані продукти вже у запасах.', 'The selected ingredients are already in your pantry.')}
      </p>}

      {photoCount !== null && <p role="status" className="mt-4 rounded-xl bg-[#EDF4EE] px-4 py-2.5 text-sm font-medium text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]">
        {t('Продукти з фото збережено в запасах ·', 'Groceries from photos saved to your pantry ·')} {photoCount}
      </p>}
      {receiptCount !== null && <p role="status" className="mt-4 rounded-xl bg-[#EDF4EE] px-4 py-2.5 text-sm font-medium text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]">
        {t('Покупки з чека додано до запасів ·', 'Receipt purchases added to your pantry ·')} {receiptCount}
      </p>}

      <UnmatchedPantryStock entries={unmatchedPantryStock} />

      {lastUse && <p role="status" className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#EDF4EE] px-4 py-2 text-sm font-medium text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]">
        <span className="min-w-0 flex-1">{lastUse.kind === 'eaten' ? t(`Позначено зʼїденим: ${lastUse.title} · ${lastUse.servings}`, `Marked as eaten: ${lastUse.title} · ${lastUse.servings}`)
          : t(`Списано: ${lastUse.title} · ${lastUse.servings}`, `Written off: ${lastUse.title} · ${lastUse.servings}`)}</span>
        <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => { void undoPreparedUse(lastUse.id).then(() => setLastUse(undefined)); }}>
          {t('Скасувати', 'Undo')}
        </Button>
      </p>}

      <UseFirstPanel current={useFirst.current} expired={useFirst.expired} dishTitle={dishTitle}
        lotLabel={(product, lot) => {
          const item = lot.ingredientId ? HOME_PANTRY_ITEMS.find(({ id }) => id === lot.ingredientId) : undefined;
          return item ? localizePantryItem(item, language).label : lot.name ?? product;
        }}
        onLots={(product, label, trigger) => { dialogTrigger.current = trigger; setLotProduct({ id: product, label }); }}
        onUseDish={(dish, trigger) => { dialogTrigger.current = trigger; setDishDialog({ kind: 'use', dish }); }}
        onRecipe={setRecipeId} />

      {stocked.length || custom.length ? (
        <div className="mt-6 space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="w-full sm:max-w-sm">
              <PantrySearch value={searchQuery} onChange={updateSearch}
                label={t('Пошук у моїх запасах', 'Search my pantry')} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-medium tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">{t('У запасах ·', 'In your pantry ·')} {stocked.length + custom.length}</span>
              <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => onNavigate('/recipes')}>
                {t('Рецепти', 'Recipes')} ({matchingRecipesCount})
              </Button>
              <Button type="button" variant="ghost" size="sm" className="px-2 text-[#5C695F] dark:text-[#A9B8AC]"
                aria-haspopup="dialog" onClick={(event) => { dialogTrigger.current = event.currentTarget; setClearing(true); }}>
                {t('Очистити все', 'Clear all')}
              </Button>
            </div>
          </div>

          {groups.length > 0 ? (
            <PantryStockGroups groups={groups} pantryStock={pantryStock} collapsed={collapsedGroups}
              day={pantryDay} lotGroups={pantryLotGroups} legacyActions={!pantryLots} onLots={(id, trigger) => {
                const item = HOME_PANTRY_ITEMS.find((item) => item.id === id);
                if (!item) return;
                dialogTrigger.current = trigger;
                setLotProduct({ id, label: localizePantryItem(item, language).label });
              }}
              onToggleCategory={(id) => (searching ? setSearchCollapsed : setCollapsed)((previous) =>
                previous.includes(id) ? previous.filter((category) => category !== id) : [...previous, id])}
              onEdit={(id, trigger) => { dialogTrigger.current = trigger; setEditingId(id); }}
              onRemove={remove} />
          ) : visibleCustom.length ? null : <div className="rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-5 dark:border-[#3A4B3E] dark:bg-[#202A22]/60">
            <p role="status" className="text-sm">{t('У ваших запасах нічого не знайдено.', 'No ingredients in your pantry match this search.')}</p>
            <Button type="button" variant="ghost" size="sm" className="mt-1 px-2" onClick={() => updateSearch('')}>
              {t('Очистити пошук', 'Clear search')}
            </Button>
          </div>}
        </div>
      ) : (
        <div ref={emptyActions} tabIndex={-1} className="mt-6 rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-6 text-center outline-none dark:border-[#3A4B3E] dark:bg-[#202A22]/60 sm:p-10">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-[#EDF4EE] text-[#568362] dark:bg-[#29362C] dark:text-[#82B38E]">
            <Refrigerator className="size-6" aria-hidden="true" />
          </span>
          <h2 className="font-serif text-2xl font-semibold">{t('У холодильнику поки порожньо', 'Your pantry is empty')}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {t('У твоїх запасах поки немає продуктів. Додай інгредієнти або переглянь усі рецепти.', 'Your pantry is empty. Add ingredients or browse all recipes.')}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={(event) => openAdd(event.currentTarget)}>
              <Plus className="size-4" aria-hidden="true" />{t('Додати продукти', 'Add ingredients')}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => onNavigate('/recipes')}>
              {t('Переглянути всі рецепти', 'Browse all recipes')}
            </Button>
          </div>
        </div>
      )}

      <section className="mt-5">
        {visibleCustom.length > 0 && <div className="mb-3 rounded-2xl border border-border">
          <h2 className="border-b border-border bg-secondary px-4 py-3 text-sm font-semibold">{t('Власні продукти', 'Custom items')}</h2>
          <ul className="divide-y divide-border">
            {visibleCustom.map(([id, item]) => {
              const lots = pantryLotGroups.get(pantryLots ? id : `legacy-custom-${id}`);
              const summary = lots ? summarizePantryLots(lots, pantryDay) : null;
              const measured = summary && summary.count > 1 ? formatPantryLotTotals(summary, language) : '';
              return <li key={id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <div className="min-w-0 flex-1 break-words text-sm">
                  <strong>{item.name}</strong>
                  <p className="text-muted-foreground">{measured || (item.stock.quantity === null ? t('Кількість не вказано', 'Quantity not specified')
                    : `${formatPantryQuantity(item.stock.quantity, language)} ${PANTRY_UNITS[item.stock.unit][language]}`)}</p>
                  {summary && <p className="text-xs text-muted-foreground">{t(`Партій: ${summary.count}`, `Lots: ${summary.count}`)}
                    {summary.expiredCount > 0 && ` · ${t('Є прострочені', 'Some expired')}`}</p>}
                  {summary?.nextExpiry && <p className="text-xs text-muted-foreground">
                    {t('Найближчий термін ·', 'Next expiry ·')} <time dateTime={summary.nextExpiry}>{summary.nextExpiry}</time>
                  </p>}
                  {item.expiresOn && isPantryExpired(item.expiresOn, pantryDay) && <p className="text-xs text-muted-foreground">
                    {t('Термін минув ·', 'Expired ·')} {item.expiresOn}
                  </p>}
                  {item.openedOn && <p className="text-muted-foreground">{t('Відкрито', 'Opened')} {item.openedOn}</p>}
                </div>
                <Button type="button" variant="ghost" size="sm" aria-label={t(`Партії · ${item.name}`, `Lots · ${item.name}`)}
                  onClick={(event) => {
                    dialogTrigger.current = event.currentTarget;
                    setLotProduct({ id: pantryLots ? id : `legacy-custom-${id}`, label: item.name ?? '' });
                  }}>{t('Партії', 'Lots')}</Button>
                {!pantryLots && <Button type="button" variant="ghost" size="sm" onClick={(event) => {
                  dialogTrigger.current = event.currentTarget; setDetailId(id);
                }}>{t('Редагувати', 'Edit')}</Button>}
              </li>;
            })}
          </ul>
        </div>}
        <Button type="button" variant="outline" size="sm" onClick={(event) => {
          dialogTrigger.current = event.currentTarget; setDetailId(newInventoryId());
        }}>{t('Додати власний продукт', 'Add custom pantry item')}</Button>
      </section>

      <PreparedDishesSection dishes={preparedDishes} uses={preparedUses} today={pantryDay} dishTitle={dishTitle}
        onAdd={(trigger) => { dialogTrigger.current = trigger; setDishDialog({ kind: 'add' }); }}
        onEdit={(dish, trigger) => { dialogTrigger.current = trigger; setDishDialog({ kind: 'edit', dish }); }}
        onUse={(dish, trigger) => { dialogTrigger.current = trigger; setDishDialog({ kind: 'use', dish }); }} />
      {dishDialog && <PreparedDishDialog key={dishDialog.kind === 'add' ? 'add' : `${dishDialog.kind}-${dishDialog.dish.id}`} mode={dishDialog}
        title={dishDialog.kind === 'add' ? '' : dishTitle(dishDialog.dish)} onClose={() => setDishDialog(undefined)} restoreFocus={restoreFocus}
        onUsed={(id, kind, servings) => setLastUse({ id, kind, servings, title: dishDialog.kind === 'add' ? '' : dishTitle(dishDialog.dish) })} />}
      <RecipeStepsDialog recipe={(recipeId && recipes.get(recipeId)) || null} open={Boolean(recipeId && recipes.has(recipeId))}
        onOpenChange={(open) => { if (!open) setRecipeId(undefined); }} />

      {adding && <PantryAddDialog onClose={() => setAdding(false)} restoreFocus={restoreFocus} onAdded={(count) => {
        setAdding(false);
        setAddedCount(count);
      }} />}
      {clearing && <PantryClearDialog onClose={() => setClearing(false)} restoreFocus={restoreFocus} onCleared={() => {
        dialogTrigger.current = addButton.current;
        setAddedCount(null);
        updateSearch('');
        setClearing(false);
      }} />}
      {editingItem && editingStock && <PantryStockDialog
        key={editingItem.id}
        label={localizePantryItem(editingItem, language).label}
        stock={editingStock}
        onChange={(stock) => setPantryStock(editingItem.id, stock)}
        onRemove={async () => {
          dialogTrigger.current = addButton.current;
          await setPantryStock(editingItem.id, null);
          setEditingId(null);
        }}
        onAddLot={() => {
          setLotProduct({ id: editingItem.id, label: localizePantryItem(editingItem, language).label, startAdding: true });
          setEditingId(null);
        }}
        onClose={() => setEditingId(null)}
        restoreFocus={restoreFocus}
      />}
      {scanning && <Suspense fallback={null}>
        <ReceiptScannerDialog onClose={() => setScanning(false)} restoreFocus={restoreFocus} onImported={(count) => {
          setReceiptCount(count);
          setAddedCount(null);
          updateSearch('');
        }} />
      </Suspense>}
      {photographing && <Suspense fallback={null}>
        <PhotoRecognitionDialog onClose={() => setPhotographing(false)} restoreFocus={restoreFocus}
          onSignIn={() => { setPhotographing(false); onNavigate('/account'); }}
          onManual={() => { setPhotographing(false); dialogTrigger.current = addButton.current; setAdding(true); }}
          onImported={(count) => {
            setPhotoCount(count);
            setAddedCount(null);
            updateSearch('');
          }} />
      </Suspense>}
      {lotProduct && <PantryLotsDialog product={lotProduct.id} label={lotProduct.label} startAdding={lotProduct.startAdding}
        onClose={() => setLotProduct(undefined)} restoreFocus={restoreFocus} />}
      {detailId && <PantryDetailsDialog details={pantryDetails[detailId]} onClose={() => setDetailId(null)} restoreFocus={restoreFocus}
        onSave={(data) => setPantryDetails(detailId, data)} />}
    </section>
  );
}
