import { AssistantLink } from '@/src/components/assistant/AssistantLink';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, ListChecks, PackageCheck, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeProduct, localizeStore } from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { orderPreferredStores } from '@/src/lib/accountPlanning';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { ProductPriceSource } from '@/src/components/cook/ProductPriceSource';
import { RestartPlannerButton } from '@/src/components/cook/RestartPlannerButton';
import { StoreShoppingActions } from '@/src/components/shopping/StoreShoppingActions';
import { GroceryReview } from '@/src/components/shopping/GroceryQuantities';
import { StoreBasketComparison } from '@/src/components/shopping/StoreBasketComparison';
import { PurchaseTransferDialog } from '@/src/components/shopping/PurchaseTransferDialog';
import { CustomShoppingProductForm, CustomShoppingProductRow } from '@/src/components/shopping/CustomShoppingProducts';
import { ShoppingCheckControl } from '@/src/components/shopping/ShoppingCheckControl';
import { ShoppingProductRow } from '@/src/components/shopping/ShoppingProductRow';
import { ShoppingFinance } from '@/src/components/shopping/ShoppingFinance';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { ingredientSearchNames, normalizeRecipeSearch } from '@/src/lib/recipeSearch';
import { recognizeIngredientIds } from '@/src/lib/food/lexicon';
import { formatMenuWeek } from '@/src/lib/menuWeeks';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { pantryShoppingGroups, shoppingGroup, shoppingGroups } from '@/src/lib/shoppingCategories';
import { cn } from '@/src/lib/utils';
import type { AppRoute } from '@/src/types/navigation';
import type { SupermarketInfo } from '@/src/types/supermarket';

const VIEW_KEY = 'smakota-shopping-view';
const panel = 'min-w-0 rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#2A372D] dark:bg-[#181F1A]';

export function ShoppingListPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const {
    selectedStore, setSelectedStoreId, cartItems, customItems, storeComparison, basketMissing,
    missingBasketLabels, subtotalUah, clearCart, plannedGroceries, plannedSubstitutes, planLoading, planUnavailable, menuConflictCount,
    unpricedPurchaseRows, toggleUnpricedPurchase, purchasedItems,
  } = useCart();
  const { hasReachedSummary, setActiveStep, menuEntries, menuWeek, weeklyBudget } = usePlanner();
  const { keyFor, storage, cloud } = useUserDataScope();
  const viewKey = keyFor(VIEW_KEY);
  const readView = () => {
    const value = storage.read(viewKey);
    return value.ok && value.value === 'store';
  };
  const [inStore, setInStore] = useState(readView);
  useEffect(() => {
    const update = () => {
      const value = storage.read(viewKey);
      setInStore(value.ok && value.value === 'store');
    };
    return cloud?.subscribeStorage(update);
  }, [cloud, storage, viewKey]);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [copied, setCopied] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferred, setTransferred] = useState(0);

  const { shopping } = usePersonalization();
  const stores = useMemo(() => orderPreferredStores(SUPERMARKETS, shopping).map((store) => localizeStore(store, language)), [language, shopping]);
  const rawStore = selectedStore ?? SUPERMARKETS[0];
  const activeStore = stores.find(({ id }) => id === rawStore.id) ?? stores[0];
  const money = (amount: number) => formatBudgetMoney(amount, language);
  const itemCount = cartItems.length + customItems.length + unpricedPurchaseRows.length;
  const boughtCount = purchasedItems.length;
  const hideBought = inStore && pendingOnly;
  const groups = shoppingGroups.flatMap((group) => {
    const items = cartItems.filter(({ product, checked }) => (!hideBought || !checked) &&
      shoppingGroup(product.category, product.priceSource?.offerName ??
        (product.retailProduct?.identity === 'reference' ? undefined : product.name)) === group.value);
    const custom = customItems.filter(({ category, checked }) => (!hideBought || !checked) && shoppingGroup(category) === group.value);
    const unpriced = unpricedPurchaseRows.filter(({ category, token }) => (!hideBought || !token) && pantryShoppingGroups[category] === group.value);
    return items.length || custom.length || unpriced.length ? [{ group, items, custom, unpriced }] : [];
  });
  const review = plannedGroceries.review.filter((need) => need.manualReview || !unpricedPurchaseRows.some((row) =>
    row.pantryId === need.pantryId && row.need.required?.unit === need.required?.unit));

  function showMode(compact: boolean) {
    setInStore(compact);
    if (cloud) void cloud.setValue(VIEW_KEY, compact ? 'store' : 'overview').catch(() => {});
    else storage.write(viewKey, compact ? 'store' : 'overview');
    if (compact && !selectedStore) setSelectedStoreId(rawStore.id);
  }

  function showSummary() {
    setActiveStep('summary');
    onNavigate('/cook');
  }

  function openTransfer() {
    setTransferred(0);
    setTransferOpen(true);
  }

  async function copyList() {
    if (!itemCount) return;
    const lines = [
      `${t('Список покупок', 'Shopping list')} (${activeStore.name}) · ${formatMenuWeek(menuWeek, language)}`,
      ...cartItems.map(({ product, quantity, lineTotalUah, checked, planned }) => {
        const localized = localizeProduct(product, language);
        const need = planned ? ` · ${t('Докупити', 'Still needed')} ${formatIngredientAmount(planned.need.shortage, language, 'measured')}` : '';
        return `${checked ? '[x]' : '[ ]'} ${localized.name} (${localized.unit}) × ${quantity} — ${money(lineTotalUah)}${need}`;
      }),
      ...unpricedPurchaseRows.map((row) =>
        `${row.token ? '[x]' : '[ ]'} ${language === 'uk' ? row.title : row.titleEn || row.title} · ${formatIngredientAmount(row.need.shortage, language, 'measured')} · ${t('ціна або фасування потребує уточнення', 'price or pack size needs confirmation')}`),
      ...customItems.map(({ checked, name, quantity }) =>
        `${checked ? '[x]' : '[ ]'} ${name} × ${quantity} · ${t('ціна невідома', 'price unknown')}`),
      `${menuConflictCount || planLoading || planUnavailable || basketMissing || customItems.length ? t('Відома сума', 'Known subtotal') : t('Орієнтовна сума', 'Estimated total')} — ${money(subtotalUah)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className={cn('mx-auto px-4 sm:px-6 lg:px-8', inStore ? 'max-w-[760px] py-5 sm:py-8' : 'max-w-[1320px] py-7 sm:py-10')}>
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E3EAE4] pb-4 dark:border-[#2A372D]">
        <div className="min-w-0">
          {!inStore && <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-[#487253] dark:text-[#9AC9A6]">
            <button type="button" onClick={hasReachedSummary ? showSummary : () => onNavigate('/')} className="inline-flex cursor-pointer items-center gap-1.5 hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {hasReachedSummary ? t('Повернутися до підсумку', 'Back to summary') : t('На головну', 'Back to Home')}
            </button>
            {menuEntries.length > 0 && <button type="button" onClick={() => onNavigate('/menu')} className="cursor-pointer hover:underline">
              {t('Моє меню', 'My Menu')}
            </button>}
          </div>}
          <h1 className={cn('font-serif text-3xl font-semibold tracking-tight sm:text-4xl', !inStore && 'mt-2')}>
            {t('Список покупок', 'Shopping List')}
          </h1>
          <p className="mt-1 text-sm font-medium tabular-nums text-[#487253] dark:text-[#9AC9A6]">
            {formatMenuWeek(menuWeek, language)}
          </p>
        </div>
        <div role="group" aria-label={t('Режим списку покупок', 'Shopping list view')}
          className="inline-flex max-w-full gap-1 rounded-xl bg-[#EDF4EE] p-1 dark:bg-[#202A22]">
          <Button type="button" size="sm" variant={inStore ? 'ghost' : 'default'} aria-pressed={!inStore} onClick={() => showMode(false)}>
            {t('Огляд', 'Overview')}
          </Button>
          <Button type="button" size="sm" variant={inStore ? 'default' : 'ghost'} aria-pressed={inStore} onClick={() => showMode(true)}>
            <ShoppingCart className="size-4" aria-hidden="true" />{t('У магазині', 'In store')}
          </Button>
        </div>
      </header>
      {!inStore && <AssistantLink intent="shopping">{t("Як оптимізувати покупки?", "How can I optimize shopping?")}</AssistantLink>}

      {!inStore && <StoreBasketComparison stores={stores} selectedStore={activeStore}
        comparison={storeComparison} customCount={customItems.length} loading={planLoading}
        incompleteMenu={menuConflictCount > 0 || planUnavailable} onSelect={setSelectedStoreId} />}
      {inStore && <label className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
        {t('Магазин для покупок', 'Shopping store')}
        <select value={selectedStore?.id ?? ''} onChange={(event) => {
          const store = stores.find(({ id }) => id === event.target.value);
          if (store) setSelectedStoreId(store.id);
        }} className="min-h-11 max-w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]">
          <option value="" disabled>{t('Оберіть магазин', 'Choose a store')}</option>
          {stores.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}

      {transferred > 0 && <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#EDF4EE] px-3 py-2 dark:bg-[#202A22]">
        <p role="status" className="text-sm">{t(`Перенесено в запаси · ${transferred} поз.`, `Transferred to pantry · ${transferred}`)}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => onNavigate('/pantry')}>{t('Відкрити запаси', 'Open pantry')}</Button>
      </div>}
      {transferOpen && <PurchaseTransferDialog onClose={() => setTransferOpen(false)} onSuccess={(count) => {
        setTransferred(count);
        setTransferOpen(false);
      }} />}

      <div className={cn('mt-4 grid items-start gap-4', !inStore && 'lg:mt-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]')}>
        <div className="min-w-0 space-y-3">
          {inStore && <CustomShoppingProductForm compact />}
          {itemCount > 0 ? (
            <div className={cn(panel, inStore ? 'p-2 sm:p-4' : 'p-3 sm:p-5')}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3EAE4] px-1 pb-2 dark:border-[#2A372D]">
                <div>
                  <p role="status" className="text-sm font-semibold tabular-nums">
                    {t(`Придбано ${boughtCount} із ${itemCount}`, `Purchased ${boughtCount} of ${itemCount}`)}
                  </p>
                  {inStore && <p className="mt-0.5 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
                    {basketMissing || menuConflictCount || customItems.length ? t('Відомий підсумок', 'Known subtotal') : t('Орієнтовний чек', 'Estimated total')}{' '}
                    · {basketMissing && !cartItems.length ? '—' : money(subtotalUah)}
                  </p>}
                </div>
                {inStore ? (
                  <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5 accent-[#568362]" checked={pendingOnly}
                      onChange={(event) => setPendingOnly(event.target.checked)} />
                    {t('Лише непридбані', 'Only remaining items')}
                  </label>
                ) : <div className="flex flex-wrap gap-2">
                  {boughtCount > 0 && <Button type="button" size="sm" onClick={openTransfer}>
                    <PackageCheck aria-hidden="true" />{t('Перенести в запаси', 'Transfer to pantry')}
                  </Button>}
                  <Button type="button" variant="secondary" size="sm" onClick={() => void copyList()}>
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    {copied ? t('Скопійовано', 'Copied') : t('Копіювати', 'Copy list')}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={clearCart}>
                    <Trash2 aria-hidden="true" />{t('Очистити', 'Clear')}
                  </Button>
                </div>}
              </div>
              {groups.length === 0 && <p className="p-3 text-sm">{t('Усі позиції позначено придбаними.', 'All items are marked purchased.')}</p>}
              {groups.map(({ group, items, custom, unpriced }) => (
                <section key={group.value} className="mt-3">
                  <h3 className="rounded-lg bg-[#EDF4EE] px-3 py-2 text-sm font-semibold dark:bg-[#202A22]">{group[language]}</h3>
                  <ul className="divide-y divide-[#E3EAE4] px-1 dark:divide-[#2A372D]">
                    {items.map((item) => <ShoppingProductRow key={item.product.id} item={item} storeId={activeStore.id} compact={inStore} />)}
                    {unpriced.map((row) => {
                      const name = language === 'uk' ? row.title : row.titleEn ?? row.title;
                      const substitutions = plannedSubstitutes.get(row.pantryId);
                      return <li key={row.id} className="py-2.5">
                        <ShoppingCheckControl name={name} checked={Boolean(row.token)} compact={inStore} onToggle={() => toggleUnpricedPurchase(row.id)}>
                          <span className="min-w-0 break-words">
                            <span className={cn('block text-sm font-semibold', row.token && 'line-through')}>{name}</span>
                            <span className="block text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                              {row.need.shortage ? `${t('Докупити', 'Still needed')} ${formatIngredientAmount(row.need.shortage, language, 'measured')} · ` : ''}
                              {t('Ціну або фасування уточніть у магазині', 'Check the price or pack size in store')}
                            </span>
                            {substitutions && [...substitutions].map(([rule, label]) => <span key={rule}
                              className="block text-xs text-[#487253] dark:text-[#9AC9A6]">
                              {t('Для заміни оберіть', 'For the substitution, choose')} · {label[language]}
                            </span>)}
                          </span>
                        </ShoppingCheckControl>
                      </li>;
                    })}
                    {custom.map((item) => <CustomShoppingProductRow key={item.id} item={item} storeId={activeStore.id} compact={inStore} />)}
                  </ul>
                </section>
              ))}
            </div>
          ) : planLoading ? (
            <p role="status" className="rounded-2xl bg-[#EDF4EE] p-4 text-sm dark:bg-[#202A22]">{t('Розраховуємо покупки…', 'Calculating shopping list…')}</p>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/45 p-6 text-center dark:border-[#3A4B3E] dark:bg-[#202A22]/60">
              <ListChecks className="mx-auto size-8 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
              <h2 className="mt-2 font-serif text-xl font-semibold">{t('Список покупок порожній', 'Your shopping list is empty')}</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-[#5C695F] dark:text-[#A9B8AC]">{menuEntries.length
                ? t('Перегляньте своє меню або додайте товар вручну.', 'Review your menu or add a shopping item.')
                : t('Додайте товар або складіть меню для розрахунку покупок.', 'Add an item or plan a menu to calculate groceries.')}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('/recipes')}>{t('Переглянути всі рецепти', 'Browse all recipes')}</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('/cook')}>{t('Перейти до підбору рецептів', 'Go to meal planner')}</Button>
              </div>
            </div>
          )}
          <GroceryReview needs={review} storeSelected={Boolean(selectedStore)} />
          {missingBasketLabels.length > 0 && (
            <details className={cn(panel, 'p-3 text-sm')}>
              <summary className="cursor-pointer font-semibold">{t('Позиції без ціни або сумісної упаковки', 'Items without a price or matching pack')}</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {missingBasketLabels.map((name, index) => <li key={index}>{name[language]}</li>)}
              </ul>
            </details>
          )}
          {menuConflictCount > 0 && <div role="status" className="rounded-xl bg-[#FEF0E8] p-3 text-sm text-[#74392F] dark:bg-[#372522] dark:text-[#F0A698]">
            <p>{t(`Сума неповна. Страв із конфліктом у меню — ${menuConflictCount}.`, `The cost is partial. Dishes with menu conflicts — ${menuConflictCount}.`)}</p>
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => onNavigate('/menu')}>{t('Переглянути меню', 'Review menu')}</Button>
          </div>}
          {planUnavailable && <p role="status" className="text-sm">{t('Не вдалося завантажити рецепти плану.', 'Could not load the planned recipes.')}</p>}
          {inStore && boughtCount > 0 && <div className="sticky bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-10 mt-2 flex justify-end">
            <Button type="button" className="min-h-11 shadow-lg" onClick={openTransfer}>
              <PackageCheck aria-hidden="true" />{t('Перенести в запаси', 'Transfer to pantry')} ({boughtCount})
            </Button>
          </div>}
        </div>

        {!inStore && <aside className="min-w-0 space-y-3">
          <ShoppingFinance budget={weeklyBudget} storeName={activeStore.name} />
          <CustomShoppingProductForm />
          <QuickAddProduct store={rawStore} />
          {itemCount > 0 && <div className={cn(panel, 'p-3')}>
            <StoreShoppingActions key={activeStore.id} storeId={activeStore.id} items={cartItems} customItems={customItems} />
          </div>}
          <RestartPlannerButton onReset={() => onNavigate('/cook')} />
        </aside>}
      </div>
    </section>
  );
}

function QuickAddProduct({ store }: { store: SupermarketInfo }) {
  const { language, t } = useSettings();
  const { cartItems, selectedStore, setSelectedStoreId, addItem } = useCart();
  const [productId, setProductId] = useState('');
  const [query, setQuery] = useState('');
  const normalized = normalizeRecipeSearch(query);
  const inCart = new Set(cartItems.map(({ product }) => product.id));
  const products = store.products.filter((product) => !inCart.has(product.id));
  const named = new Set(normalized ? recognizeIngredientIds(query) : []);
  const matching = products.filter((product) => (product.pantryMatchId && named.has(product.pantryMatchId)) ||
    [product.name, localizeProduct(product, 'en').name, ...ingredientSearchNames(product.pantryMatchId)]
      .some((name) => normalizeRecipeSearch(name).includes(normalized)));
  const selected = matching.find(({ id }) => id === productId) ?? matching[0];
  const inputClass = 'h-11 w-full min-w-0 rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#2A372D] dark:bg-[#181F1A]';
  if (!products.length) return null;

  return <div className={cn(panel, 'p-4 sm:p-5')}>
    <h3 className="font-serif text-lg font-semibold">{t('Додати продукт до списку', 'Add item to list')}</h3>
    <div className="mt-2 space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-[#5C695F] dark:text-[#A9B8AC]" aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          aria-label={t('Пошук продукту для покупок', 'Search shopping products')} placeholder={t('Знайти продукт…', 'Search ingredient…')}
          className={cn(inputClass, 'pl-9')} />
      </div>
      {matching.length > 0 ? <>
        <select value={selected?.id ?? ''} onChange={(event) => setProductId(event.target.value)}
          aria-label={t('Обрати продукт для додавання у список покупок', 'Choose item to add to shopping list')} className={inputClass}>
          {matching.map((product) => {
            const localized = localizeProduct(product, language);
            return <option key={product.id} value={product.id}>{localized.name} ({localized.unit}) — {formatBudgetMoney(localized.priceUah, language)}</option>;
          })}
        </select>
        <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
          <ProductPriceSource source={selected?.priceSource} brandId={selected?.retailProduct?.brandId}
            lastPrice={selected?.lastRecordedPrice} priceUah={selected?.priceUah} />
        </p>
      </> : <p role="status" className="text-xs">{t('Продуктів за цим запитом не знайдено.', 'No products match this search.')}</p>}
      <Button type="button" variant="secondary" className="w-full" disabled={!selected} onClick={() => {
        if (!selected) return;
        if (!selectedStore) setSelectedStoreId(store.id);
        addItem(selected.id);
        setProductId('');
      }}>
        <Plus aria-hidden="true" />{t('Додати у список', 'Add to list')}
      </Button>
    </div>
  </div>;
}
