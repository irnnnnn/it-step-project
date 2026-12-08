import { Store, TrendingDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSettings } from '@/src/context/SettingsContext';
import { PRICE_SNAPSHOT_CHECKED_ON } from '@/src/data/supermarkets';
import { SupermarketLogo } from '@/src/components/cook/SupermarketLogo';
import { optimizeBasketAcrossStores, type compareShoppingBaskets } from '@/src/lib/shoppingBasket';
import { localizeProduct } from '@/src/data/translations';
import type { SupermarketId, SupermarketInfo } from '@/src/types/supermarket';
import { cn } from '@/src/lib/utils';
import { roundUah } from '@/src/lib/retailMath';

interface StoreBasketComparisonProps {
  stores: SupermarketInfo[];
  selectedStore: SupermarketInfo;
  comparison: ReturnType<typeof compareShoppingBaskets>;
  customCount: number;
  loading: boolean;
  incompleteMenu?: boolean;
  onSelect: (id: SupermarketId) => void;
}

export function StoreBasketComparison({ stores, selectedStore, comparison, customCount, loading, incompleteMenu = false, onSelect }: StoreBasketComparisonProps) {
  const { language, t } = useSettings();
  const [split, setSplit] = useState(false);
  const [maximumStores, setMaximumStores] = useState(2);
  const [tripCost, setTripCost] = useState('');
  const eligible = split && !loading && !incompleteMenu && !customCount;
  const parsedTripCost = Number(tripCost.replace(',', '.'));
  const splitResult = useMemo(() => eligible ? optimizeBasketAcrossStores(comparison, maximumStores, parsedTripCost) : null,
    [comparison, eligible, maximumStores, parsedTripCost]);
  const single = useMemo(() => splitResult ? optimizeBasketAcrossStores(comparison, 1, parsedTripCost) : null,
    [comparison, parsedTripCost, splitResult]);
  const { quotes, requestedCount, comparableCount, cheapestUah, usingCommonSubset } = comparison;
  const dateFormat = new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const asDate = (date: string) => new Date(`${date}T00:00:00Z`);
  const date = dateFormat.format(asDate(PRICE_SNAPSHOT_CHECKED_ON));
  const currency = new Intl.NumberFormat(language === 'uk' ? 'uk-UA' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (value: number) => `${currency.format(value)} ${t('₴', 'UAH')}`;
  const active = quotes.find((quote) => quote.storeId === selectedStore.id)?.comparableUah;
  const comparableTotals = quotes.flatMap(({ comparableUah }) => comparableUah === null ? [] : [comparableUah]);
  const maximumSaving = cheapestUah === null ? 0 : roundUah(Math.max(...comparableTotals) - cheapestUah);
  const savingFromSelected = active == null || cheapestUah === null ? 0 : roundUah(active - cheapestUah);
  const canCompare = !loading && !incompleteMenu && customCount === 0 && cheapestUah !== null;

  return (
    <section className="mt-8" aria-labelledby="basket-comparison-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 id="basket-comparison-heading" className="flex items-center gap-2 font-serif text-xl font-semibold">
          <Store className="size-5 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
          {t('Порівняння кошиків', 'Basket comparison')}
        </h2>
        <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t(`Останнє оновлення цін — ${date}`, `Prices last updated on ${date}`)}</p>
      </div>
      <p className="mb-3 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
        {t('Знімки цін для Одеси. Перевірені ціни взято з каталогів на вказані дати. Для інших позицій можуть бути довідкові оцінки.',
           'Odesa price snapshots. Checked prices come from catalogs on the dates shown. Other items may have reference estimates.')}
      </p>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t('Режим порівняння', 'Comparison mode')}>
        {[false, true].map((value) => <button key={String(value)} type="button" aria-pressed={split === value}
          onClick={() => setSplit(value)} className={cn('min-h-11 rounded-xl border px-3 text-sm focus-visible:ring-2 focus-visible:ring-[#568362]',
            split === value ? 'border-[#568362] bg-[#EDF4EE] dark:bg-[#26372A]' : 'border-[#E3EAE4] dark:border-[#3A4B3E]')}>
          {value ? t('Кілька магазинів', 'Multiple stores') : t('Один магазин', 'One store')}
        </button>)}
      </div>
      {split ? <div className="mb-4 space-y-3 rounded-2xl border border-[#E3EAE4] p-4 dark:border-[#3A4B3E]">
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="grid gap-1">{t('Максимум магазинів', 'Maximum stores')}
            <select value={maximumStores} onChange={(event) => setMaximumStores(Number(event.target.value))}
              className="min-h-11 rounded-lg border border-[#D2DDD4] bg-transparent px-2 dark:border-[#3A4B3E] dark:bg-[#181F1A]">
              {stores.map((_, index) => <option key={index + 1}>{index + 1}</option>)}
            </select>
          </label>
          <label className="grid gap-1">{t('Дорога або доставка на магазин, ₴', 'Travel or delivery per store, UAH')}
            <input inputMode="decimal" value={tripCost} onChange={(event) => setTripCost(event.target.value)} placeholder="0"
              className="min-h-11 max-w-48 rounded-lg border border-[#D2DDD4] bg-transparent px-2 text-base dark:border-[#3A4B3E]" />
          </label>
        </div>
        {splitResult ? <>
          <p className="font-semibold">{t('Разом', 'Total')} · {money(splitResult.totalUah)} <span className="text-xs font-normal">
            ({t('Продукти', 'Groceries')} {money(splitResult.packsUah)} · {t('Дорога або доставка', 'Travel or delivery')} {money(splitResult.tripUah)})
          </span></p>
          {single && single.totalUah > splitResult.totalUah && <p className="text-sm">{t('Економія порівняно з одним магазином', 'Savings versus one store')} · {money(roundUah(single.totalUah - splitResult.totalUah))}</p>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {[...splitResult.groups].map(([storeId, lines]) => <li key={storeId} className="min-w-0 rounded-lg bg-[#EDF4EE] p-3 text-sm dark:bg-[#202A22]">
              <strong>{stores.find(({ id }) => id === storeId)?.name}</strong>
              <ul className="mt-1 space-y-1">
                {lines.map(({ product, quantity, lineTotalUah }, index) => {
                  const localized = localizeProduct(product, language);
                  return <li key={`${product.id}-${index}`} className="break-words">{localized.name} · {quantity} × {localized.unit} · {money(lineTotalUah)}</li>;
                })}
              </ul>
            </li>)}
          </ul>
        </> : <p role="status" className="text-sm">
          {!Number.isFinite(parsedTripCost) || parsedTripCost < 0
            ? t('Введіть невід’ємну вартість дороги або доставки.', 'Enter a nonnegative travel or delivery cost.')
            : !requestedCount ? t('Додайте продукти до списку покупок.', 'Add items to the shopping list.')
            : t('Для розподілу потрібні виміряна кількість і перевірена ціна для кожної позиції в межах вибраної кількості магазинів.',
                'Splitting requires a measured amount and a checked price for every item within the selected store limit.')}
        </p>}
      </div> : <>
      {incompleteMenu && <p className="mb-3 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
        {t('Порівняння часткове до уточнення меню.', 'The comparison is partial until you review your menu.')}
      </p>}
      {customCount > 0 && <p className="mb-3 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
        {t(`Власних позицій без ціни — ${customCount}. Підсумки охоплюють товари з каталогу.`,
           `Custom items without a price — ${customCount}. Totals cover catalog products.`)}
      </p>}
      {!loading && requestedCount > 0 && cheapestUah === null && <p className="mb-3 rounded-xl bg-[#EDF4EE] px-3 py-2 text-sm dark:bg-[#202A22]">
        {usingCommonSubset
          ? t(`Спільні ціни є для ${comparableCount} із ${requestedCount} позицій. Для оцінки економії потрібні два повні кошики.`,
            `All chains have prices for ${comparableCount} of ${requestedCount} items. Savings require two complete baskets.`)
          : t('Для оцінки економії потрібні два повні кошики. Нижче показано доступні суми.',
            'Savings require two complete baskets. The available subtotals are shown below.')}
      </p>}
      {canCompare && maximumSaving > 0 && <p className="mb-3 flex items-start gap-2 text-sm font-semibold text-[#487253] dark:text-[#9AC9A6]">
        <TrendingDown className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {savingFromSelected > 0
          ? t(`Потенційна економія проти «${selectedStore.name}» — ${money(savingFromSelected)}`,
              `Potential savings compared with ${selectedStore.name} — ${money(savingFromSelected)}`)
          : t(`Потенційна економія проти найдорожчого варіанта — ${money(maximumSaving)}`,
              `Potential savings compared with the highest estimate — ${money(maximumSaving)}`)}
      </p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {stores.map((store) => {
          const quote = quotes.find(({ storeId }) => storeId === store.id);
          const isSelected = store.id === selectedStore.id;
          const winner = canCompare && quote?.complete && quote.comparableUah === cheapestUah;
          const checkedWindow = quote?.firstCheckedOn && quote.lastCheckedOn
            ? dateFormat.formatRange(asDate(quote.firstCheckedOn), asDate(quote.lastCheckedOn)) : null;
          const quoteId = `store-quote-${store.id}`;
          const description = !requestedCount && !loading ? undefined :
            [`${quoteId}-price`, !loading && quote && `${quoteId}-coverage`, winner && `${quoteId}-cheapest`]
              .filter(Boolean).join(' ');
          return (
            <button key={store.id} type="button" aria-label={store.name} aria-describedby={description}
              aria-pressed={isSelected} onClick={() => onSelect(store.id)}
              className={cn('flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected ? 'border-[#568362] bg-[#EDF4EE] dark:border-[#639470] dark:bg-[#202A22]'
                  : 'border-[#E3EAE4] bg-[#FDFCFA] hover:bg-[#EDF4EE]/45 dark:border-[#2A372D] dark:bg-[#181F1A] dark:hover:bg-[#202A22]')}>
              <SupermarketLogo id={store.id} />
              <span className="text-sm font-semibold">{store.name}</span>
              {requestedCount > 0 || loading ? (
                <>
                  <span id={`${quoteId}-price`} className="font-serif text-base font-semibold tabular-nums">
                    {loading ? '…' : quote?.pricedCount ? money(quote.totalUah) : '—'}
                  </span>
                  {!loading && quote && <>
                    <span id={`${quoteId}-coverage`} className="text-[11px] text-[#5C695F] dark:text-[#A9B8AC]">
                      {quote.complete ? t('Повний кошик', 'Full basket') : quote.pricedCount ? t('Часткова сума', 'Partial total') : t('Цін немає', 'No prices')}
                      {t(` · оцінено ${quote.coveredCount} з ${requestedCount}`, ` · ${quote.coveredCount} of ${requestedCount} priced`)}
                    </span>
                    {quote.pricedCount > 0 && <span className="text-[11px] leading-snug text-[#5C695F] dark:text-[#A9B8AC]">
                      {t(`Перевірені — ${quote.verifiedCount}/${requestedCount} · довідкові — ${quote.referenceCount} · без ціни — ${quote.missing}`,
                         `Checked — ${quote.verifiedCount}/${requestedCount} · reference — ${quote.referenceCount} · unpriced — ${quote.missing}`)}
                    </span>}
                    {checkedWindow && <span className="text-[11px] text-[#5C695F] dark:text-[#A9B8AC]">{t(`Перевірено ${checkedWindow}`, `Checked ${checkedWindow}`)}</span>}
                    {usingCommonSubset && quote.comparableUah !== null && <span className="text-[11px] text-[#5C695F] dark:text-[#A9B8AC]">
                      {t(`Спільні позиції · ${money(quote.comparableUah)}`, `Common items · ${money(quote.comparableUah)}`)}
                    </span>}
                  </>}
                  {winner && <span id={`${quoteId}-cheapest`} className="rounded-lg bg-[#DCE9DE] px-2 py-1 text-[11px] font-semibold text-[#334A38] dark:bg-[#304436] dark:text-[#C5D9C9]">
                    {t('Найнижча оцінка повного кошика', 'Lowest full-basket estimate')}
                  </span>}
                </>
              ) : null}
            </button>
          );
        })}
      </div>
      </>}
    </section>
  );
}
