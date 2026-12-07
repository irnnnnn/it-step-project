import { ingredientSearchNames, normalizeRecipeSearch } from '@/src/lib/recipeSearch';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ListChecks,
  Minus,
  Plus,
  PackageCheck,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { STOREFRONTS } from '@/src/data/storefronts';
import { localizeProduct, localizeStore, PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { ProductPriceSource } from '@/src/components/cook/ProductPriceSource';
import { RestartPlannerButton } from '@/src/components/cook/RestartPlannerButton';
import { StoreShoppingActions } from '@/src/components/shopping/StoreShoppingActions';
import { GroceryQuantities, GroceryReview } from '@/src/components/shopping/GroceryQuantities';
import { StoreBasketComparison } from '@/src/components/shopping/StoreBasketComparison';
import { PurchaseTransferDialog } from '@/src/components/shopping/PurchaseTransferDialog';
import { CustomShoppingProductForm, CustomShoppingProductRow, shoppingCategories } from '@/src/components/shopping/CustomShoppingProducts';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { getUnitPrice } from '@/src/lib/shoppingBasket';
import { formatMenuWeek } from '@/src/lib/menuWeeks';
import { cn } from '@/src/lib/utils';

interface ShoppingListPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ShoppingListPage({ onNavigate }: ShoppingListPageProps) {
  const { language, t } = useSettings();
  const {
    selectedStoreId,
    setSelectedStoreId,
    selectedStore,
    cartItems,
    customItems,
    storeComparison,
    basketMissing,
    missingBasketLabels,
    totalItemsCount,
    subtotalUah,
    addItem,
    setQuantity,
    removeItem,
    toggleChecked,
    clearCart,
    plannedGroceries,
    plannedSubstitutes,
    planLoading,
    planUnavailable,
    menuConflictCount,
  } = useCart();
  const { hasReachedSummary, setActiveStep, menuEntries, menuWeek } = usePlanner();

  const handleBackToSummary = () => {
    setActiveStep('summary');
    onNavigate('/cook');
  };

  const [quickAddProductId, setQuickAddProductId] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferred, setTransferred] = useState(0);

  const formatPrice = (val: number) =>
    language === 'uk'
      ? `${val.toFixed(2).replace('.', ',')} ₴`
      : `${val.toFixed(2)} UAH`;

  const localizedStores = useMemo(
    () => SUPERMARKETS.map((s) => localizeStore(s, language)),
    [language]
  );
  const rawActiveStore = selectedStore ?? SUPERMARKETS[0];
  const activeStore = localizedStores.find((store) => store.id === rawActiveStore.id)
    ?? localizedStores[0];

  const availableToQuickAdd = useMemo(() => {
    const inListIds = new Set(cartItems.map((item) => item.product.id));
    return rawActiveStore.products.filter((product) => !inListIds.has(product.id));
  }, [rawActiveStore, cartItems]);

  const normalizedQuery = normalizeRecipeSearch(productQuery);
  const matchingProducts = availableToQuickAdd
    .filter((product) =>
      [product.name, localizeProduct(product, 'en').name, ...ingredientSearchNames(product.pantryMatchId)]
        .some((name) => normalizeRecipeSearch(name).includes(normalizedQuery))
    )
    .map((product) => localizeProduct(product, language));
  const selectedQuickProduct = matchingProducts.find((product) => product.id === quickAddProductId)
    ?? matchingProducts[0];

  const itemCount = cartItems.length + customItems.length;
  const boughtCount = [...cartItems, ...customItems].filter((item) => item.checked).length;
  const groupedItems = shoppingCategories.flatMap((category) => {
    const items = cartItems.filter(({ product }) => product.category === category);
    const custom = customItems.filter((item) => item.category === category);
    return items.length || custom.length ? [{ category, items, custom }] : [];
  });

  const handleQuickAdd = () => {
    if (!selectedStoreId) {
      setSelectedStoreId(activeStore.id);
    }
    const targetId = selectedQuickProduct?.id;
    if (targetId) {
      addItem(targetId);
      setQuickAddProductId('');
    }
  };

  const handleCopyShoppingList = async () => {
    if (itemCount === 0) return;
    const lines = [
      `${t('Список покупок', 'Shopping list')} (${activeStore.name}) · ${formatMenuWeek(menuWeek, language)}`,
      ...cartItems.map(({ product, quantity, lineTotalUah, checked, planned }) => {
        const p = localizeProduct(product, language);
        const need = planned
          ? ` · ${t('Докупити', 'Still needed')} ${formatIngredientAmount(planned.need.shortage, language, 'measured')}`
          : '';
        return `${checked ? '[x]' : '[ ]'} ${p.name} (${p.unit}) × ${quantity} — ${formatPrice(lineTotalUah)}${need}`;
      }),
      ...customItems.map(({ checked, name, quantity }) =>
        `${checked ? '[x]' : '[ ]'} ${name} × ${quantity} · ${t('ціна невідома', 'price unknown')}`),
      `${menuConflictCount || planLoading || planUnavailable || basketMissing || customItems.length ? t('Відома сума', 'Known subtotal') : t('Орієнтовна сума', 'Estimated total')} — ${formatPrice(subtotalUah)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures in restricted browser contexts
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-7 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
            {hasReachedSummary ? (
              <>
                <button
                  type="button"
                  onClick={handleBackToSummary}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#568362] dark:text-[#82B38E] transition-colors hover:text-[#487253] dark:hover:text-[#9AC9A6] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Повернутися до підсумку', 'Back to summary')}</span>
                </button>
                <span
                  aria-hidden="true"
                  className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                >
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="inline-flex items-center gap-1 text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] cursor-pointer"
                >
                  <span>{t('На головну', 'Home')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1.5 text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{t('На головну', 'Back to Home')}</span>
              </button>
            )}
            {menuEntries.length > 0 && (
              <button type="button" onClick={() => onNavigate('/menu')}
                className="cursor-pointer font-semibold text-[#487253] hover:underline dark:text-[#9AC9A6]">
                {t('Моє меню', 'My Menu')}
              </button>
            )}
          </div>

          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl">
            {t('Список покупок', 'Shopping List')}
          </h1>
          <p className="mt-1 text-sm font-medium tabular-nums text-[#487253] dark:text-[#9AC9A6]">{formatMenuWeek(menuWeek, language)}</p>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Порівняйте вартість кошика в семи мережах і оберіть магазин для списку покупок.',
              'Compare the cost of your basket across seven chains and choose a store for your shopping list.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <RestartPlannerButton onReset={() => onNavigate('/cook')} />
          {hasReachedSummary ? (
            <Button type="button" className="cta-header-btn" onClick={handleBackToSummary}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('Повернутися до підсумку', 'Back to summary')}</span>
            </Button>
          ) : (
            <Button type="button" className="cta-header-btn" onClick={() => onNavigate('/cook')}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>{t('Підібрати рецепти й бюджет', 'Plan recipes & budget')}</span>
            </Button>
          )}
        </div>
      </div>

      <StoreBasketComparison stores={localizedStores} selectedStore={activeStore}
        comparison={storeComparison} customCount={customItems.length} loading={planLoading} incompleteMenu={menuConflictCount > 0 || planUnavailable} onSelect={setSelectedStoreId} />

      {transferred > 0 && <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#EDF4EE] px-4 py-2 dark:bg-[#202A22]">
        <p role="status" className="text-sm">{t(`Перенесено в запаси · ${transferred} поз.`, `Transferred to pantry · ${transferred}`)}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => onNavigate('/pantry')}>{t('Відкрити запаси', 'Open pantry')}</Button>
      </div>}
      {transferOpen && <PurchaseTransferDialog onClose={() => setTransferOpen(false)} onSuccess={(count) => {
        setTransferred(count);
        setTransferOpen(false);
      }} />}

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {itemCount > 0 ? (
            <div className="rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-4">
                <div className="text-sm font-semibold text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
                  {t('Позицій у списку:', 'Items in list:')} {itemCount} ·{' '}
                  {t('Куплено:', 'Purchased:')} {boughtCount}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {boughtCount > 0 && <Button type="button" size="sm" onClick={() => { setTransferred(0); setTransferOpen(true); }}>
                    <PackageCheck className="size-4" aria-hidden="true" />{t('Перенести в запаси', 'Transfer to pantry')}
                  </Button>}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleCopyShoppingList}
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>{t('Скопійовано', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>{t('Копіювати', 'Copy list')}</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearCart}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t('Очистити', 'Clear')}</span>
                  </Button>
                </div>
              </div>

              {groupedItems.map(({ category, items, custom }) => (
              <section key={category} className="mt-4">
                <h3 className="rounded-lg bg-[#EDF4EE] px-3 py-2 text-sm font-semibold dark:bg-[#202A22]">
                  {category === 'Інше' ? t('Інше', 'Other') : language === 'uk' ? category : PRODUCT_CATEGORY_EN[category]}
                </h3>
                <ul className="divide-y divide-[#E3EAE4] dark:divide-[#2A372D]">
                {items.map(({ product, quantity, lineTotalUah, checked, planned, requested }) => {
                  const localizedProd = localizeProduct(product, language);
                  const unitPrice = getUnitPrice(product);
                  const substitutes = plannedSubstitutes.get(product.pantryMatchId);
                  const searchName = HOME_PANTRY_ITEMS.find((item) => item.id === product.pantryMatchId)
                    ?.label ?? product.name;
                  return (
                    <li
                      key={product.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => toggleChecked(product.id)}
                          aria-pressed={checked}
                          className="flex w-full items-center gap-3.5 text-left cursor-pointer"
                        >
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors',
                              checked
                                ? 'step-check-pop border-[#568362] dark:border-[#639470] bg-[#568362] dark:bg-[#639470] text-white'
                                : 'border-[#C2D1C5] dark:border-[#3A4B3E] bg-[#FDFCFA] dark:bg-[#181F1A]'
                            )}
                          >
                            {checked && (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span
                              className={cn(
                                'block truncate text-sm font-medium transition-colors',
                                checked
                                  ? 'text-[#768479] dark:text-[#839387] line-through'
                                  : 'text-[#222B24] dark:text-[#F1F5F1]'
                              )}
                            >
                              {localizedProd.name}
                            </span>
                            <span className="block text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                              {t('Упаковка', 'Pack')} {localizedProd.unit} · {formatPrice(localizedProd.priceUah)}
                              {unitPrice && ` · ${formatPrice(unitPrice.priceUah)}/${unitPrice.unit === 'kg' ? t('кг', 'kg') : t('л', 'L')}`}
                            </span>
                          </span>
                        </button>
                        {substitutes?.size && <div className="ml-[2.375rem] mt-1 space-y-1 text-xs text-[#487253] dark:text-[#9AC9A6]">
                          {[...substitutes].map(([rule, label]) => <p key={rule}>{t('Для заміни оберіть', 'For the substitution, choose')} · {label[language]}</p>)}
                        </div>}
                        {planned && (
                          <div className="ml-[2.375rem] mt-2">
                            <GroceryQuantities need={planned.need} purchase={{ pack: planned.pack, quantity }} />
                          </div>
                        )}
                        {requested && (!planned || planned.need.shortage.value !== requested.value) && (
                          <p className="ml-[2.375rem] mt-1 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
                            {planned ? t('Вибрана кількість', 'Selected quantity') : t('Потрібно', 'Required')}{' '}
                            <strong className="font-medium text-[#222B24] dark:text-[#F1F5F1]">{formatIngredientAmount(requested, language, 'measured')}</strong>
                          </p>
                        )}
                        <div className="ml-[2.375rem] mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                          <ProductPriceSource source={product.priceSource} brandId={product.retailProduct?.brandId} />
                          <a
                            href={STOREFRONTS[activeStore.id].search(searchName)}
                            target="_blank"
                            rel="noreferrer"
                            className="underline underline-offset-2 hover:text-[#222B24] dark:hover:text-[#F1F5F1]"
                            aria-label={`${t('Знайти в магазині', 'Find in store')} · ${localizedProd.name}`}
                          >
                            {t('Знайти в магазині', 'Find in store')}
                          </a>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="flex items-center gap-1 rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-0.5">
                          <button
                            type="button"
                            aria-label={`${t('Зменшити кількість:', 'Decrease quantity:')} ${
                              localizedProd.name
                            }`}
                            onClick={() => setQuantity(product.id, quantity - 1)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center text-xs font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`${t('Збільшити кількість:', 'Increase quantity:')} ${
                              localizedProd.name
                            }`}
                            onClick={() => addItem(product.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <span className="w-24 text-right text-sm font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">
                          {formatPrice(lineTotalUah)}
                        </span>

                        <button
                          type="button"
                          aria-label={`${t('Прибрати зі списку:', 'Remove from list:')} ${
                            localizedProd.name
                          }`}
                          onClick={() => removeItem(product.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#768479] dark:text-[#839387] transition-colors hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] hover:text-[#B94A3E] dark:hover:text-[#E07A6E] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
                {custom.map((item) => <CustomShoppingProductRow key={item.id} item={item} storeId={activeStore.id} />)}
                </ul>
              </section>
              ))}
            </div>
          ) : planLoading ? (
            <p role="status" className="rounded-2xl bg-[#EDF4EE] dark:bg-[#202A22] p-5 text-sm">
              {t('Розраховуємо покупки…', 'Calculating shopping list…')}
            </p>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#C2D1C5] dark:border-[#3A4B3E] bg-[#EDF4EE]/45 dark:bg-[#202A22]/60 p-10 text-center">
              <ListChecks
                className="mx-auto h-9 w-9 text-[#568362] dark:text-[#82B38E]"
                aria-hidden="true"
              />
              <h2 className="mt-4 font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                {t('Список покупок порожній', 'Your shopping list is empty')}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {menuEntries.length > 0 ? t(
                  'Заплановані страви доступні в розділі «Моє меню». Ви можете додати товар вручну або переглянути всі рецепти.',
                  'Your planned dishes are in “My Menu”. You can add an item manually or browse all recipes.',
                ) : t(
                  'Складіть меню, щоб розрахувати потрібні покупки, або додайте товар вручну.',
                  'Plan a menu to calculate what you need to buy, or add an item manually.',
                )}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" onClick={() => onNavigate('/recipes')}>
                  {t('Переглянути всі рецепти', 'Browse all recipes')}
                </Button>
                <Button type="button" onClick={() => onNavigate('/cook')}>
                  {t('Перейти до підбору рецептів', 'Go to meal planner')}
                </Button>
              </div>
            </div>
          )}
          <GroceryReview needs={plannedGroceries.review} />
          {missingBasketLabels.length > 0 && (
            <details className="rounded-2xl border border-[#E3EAE4] p-4 text-sm dark:border-[#2A372D]">
              <summary className="cursor-pointer font-semibold">{t('Позиції без ціни або сумісної упаковки', 'Items without a price or matching pack')}</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {missingBasketLabels.map((name, index) => <li key={index}>{name[language]}</li>)}
              </ul>
            </details>
          )}
          {menuConflictCount > 0 && (
            <div role="status" className="mt-4 rounded-xl bg-[#FEF0E8] p-3 text-sm text-[#74392F] dark:bg-[#372522] dark:text-[#F0A698]">
              <p>{t(`Сума неповна. Страв із конфліктом у меню — ${menuConflictCount}.`,
                `The cost is partial. Dishes with menu conflicts — ${menuConflictCount}.`)}</p>
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => onNavigate('/menu')}>{t('Переглянути меню', 'Review menu')}</Button>
            </div>
          )}
          {planUnavailable && (
            <p role="status" className="text-sm">
              {t('Не вдалося завантажити рецепти плану.', 'Could not load the planned recipes.')}
            </p>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] p-6">
            <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
              {menuConflictCount || planLoading || planUnavailable || basketMissing || customItems.length ? t('Відомий підсумок', 'Known subtotal') : t('Орієнтовний чек', 'Estimated total')} · {activeStore.name}
            </div>
            <div className="mt-2 font-serif text-3xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
              {formatPrice(subtotalUah)}
            </div>
            <p className="mt-1.5 text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
              {language === 'uk'
                ? `У списку ${totalItemsCount} од. товарів. Ціни з одеських каталогів мають посилання на джерело.`
                : `${totalItemsCount} items. Odesa catalog prices link to their sources.`}
            </p>
            {itemCount > 0 && (
              <StoreShoppingActions key={activeStore.id} storeId={activeStore.id} items={cartItems} customItems={customItems} />
            )}
            {hasReachedSummary && (
              <Button
                type="button"
                variant="secondary"
                className="mt-4 w-full bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/85 dark:hover:bg-[#181F1A]/85"
                onClick={handleBackToSummary}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t(
                    'Повернутися до підсумку і рецептів',
                    'Back to summary & recipes'
                  )}
                </span>
              </Button>
            )}
          </div>

          <CustomShoppingProductForm />
          {availableToQuickAdd.length > 0 && (
            <div className="rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-6">
              <h3 className="font-serif text-lg font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                {t('Додати продукт до списку', 'Add item to list')}
              </h3>
              <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {language === 'uk'
                  ? `Оберіть продукт з орієнтовною ціною для ${activeStore.name}.`
                  : `Choose an ingredient with an estimated price for ${activeStore.name}.`}
              </p>

              <div className="mt-4 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#5C695F] dark:text-[#A9B8AC]" aria-hidden="true" />
                  <input
                    type="search"
                    value={productQuery}
                    onChange={(event) => setProductQuery(event.target.value)}
                    aria-label={t('Пошук продукту для покупок', 'Search shopping products')}
                    placeholder={t('Знайти продукт...', 'Search ingredient...')}
                    className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] pl-10 pr-4 text-sm text-[#222B24] dark:text-[#F1F5F1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                  />
                </div>
                {matchingProducts.length === 0 && (
                  <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]" role="status">
                    {t('Продуктів за цим запитом не знайдено.', 'No products match this search.')}
                  </p>
                )}
                {matchingProducts.length > 0 && (
                  <>
                    <select
                      value={selectedQuickProduct?.id ?? ''}
                      onChange={(e) => setQuickAddProductId(e.target.value)}
                      aria-label={t(
                        'Обрати продукт для додавання у список покупок',
                        'Choose item to add to shopping list'
                      )}
                      className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] px-3 text-sm text-[#222B24] dark:text-[#F1F5F1] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                    >
                      {matchingProducts.map((prod) => (
                        <option
                          key={prod.id}
                          value={prod.id}
                          className="bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1]"
                        >
                          {prod.name} ({prod.unit}) — {formatPrice(prod.priceUah)}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                      <ProductPriceSource source={selectedQuickProduct?.priceSource} brandId={selectedQuickProduct?.retailProduct?.brandId} />
                    </p>
                  </>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={handleQuickAdd}
                  disabled={!selectedQuickProduct}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Додати у список', 'Add to list')}</span>
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
