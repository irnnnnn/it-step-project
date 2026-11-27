import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ListChecks,
  Minus,
  Plus,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { useCart } from '@/src/context/CartContext';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { SupermarketLogo } from '@/src/components/cook/SupermarketLogo';
import { cn } from '@/src/lib/utils';

interface ShoppingListPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ShoppingListPage({ onNavigate }: ShoppingListPageProps) {
  const {
    selectedStoreId,
    setSelectedStoreId,
    selectedStore,
    cartItems,
    totalItemsCount,
    subtotalUah,
    addItem,
    setQuantity,
    removeItem,
    toggleChecked,
    clearCart,
  } = useCart();

  const [quickAddProductId, setQuickAddProductId] = useState('');
  const [copied, setCopied] = useState(false);

  const activeStore = selectedStore ?? SUPERMARKETS[0];

  const availableToQuickAdd = useMemo(() => {
    const inListIds = new Set(cartItems.map((item) => item.product.id));
    return activeStore.products.filter((p) => !inListIds.has(p.id));
  }, [activeStore, cartItems]);

  const boughtCount = cartItems.filter((item) => item.checked).length;

  const handleQuickAdd = () => {
    if (!selectedStoreId) {
      setSelectedStoreId(activeStore.id);
    }
    const targetId = quickAddProductId || availableToQuickAdd[0]?.id;
    if (targetId) {
      addItem(targetId);
      setQuickAddProductId('');
    }
  };

  const handleCopyShoppingList = async () => {
    if (cartItems.length === 0) return;
    const lines = [
      `Список покупок (${activeStore.name})`,
      ...cartItems.map(
        ({ product, quantity, lineTotalUah, checked }) =>
          `${checked ? '[x]' : '[ ]'} ${product.name} (${product.unit}) × ${quantity} — ${lineTotalUah
            .toFixed(2)
            .replace('.', ',')} ₴`
      ),
      `Орієнтовна сума: ${subtotalUah.toFixed(2).replace('.', ',')} ₴`,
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
      <div className="flex flex-col justify-between gap-4 border-b border-[#E3EAE4] pb-7 sm:flex-row sm:items-end">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C695F] transition-colors hover:text-[#568362] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>На головну</span>
          </button>

          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl">
            Список покупок
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F]">
            Інгредієнти, яких бракує до вибраних рецептів, з актуальними орієнтовними цінами в супермаркеті. Можна порівняти загальну вартість кошика між мережами.
          </p>
        </div>

        <Button type="button" onClick={() => onNavigate('/cook')}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Підібрати рецепти й бюджет</span>
        </Button>
      </div>

      {/* Store price comparison selector */}
      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#222B24]">
            <Store className="h-4 w-4 text-[#568362]" aria-hidden="true" />
            <span>Мережа для розрахунку цін</span>
          </div>
          <span className="text-xs text-[#5C695F]">
            Обрано: <strong className="text-[#222B24]">{activeStore.name}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SUPERMARKETS.map((store) => {
            const isSelected = store.id === (selectedStoreId ?? activeStore.id);
            return (
              <button
                key={store.id}
                type="button"
                onClick={() => setSelectedStoreId(store.id)}
                aria-pressed={isSelected}
                className={cn(
                  'flex flex-col items-center justify-center gap-2 rounded-2xl border p-3.5 text-center transition-colors cursor-pointer',
                  isSelected
                    ? 'border-[#568362] bg-[#EDF4EE]'
                    : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/45'
                )}
              >
                <div className="scale-90">
                  <SupermarketLogo id={store.id} />
                </div>
                <div className="text-sm font-semibold text-[#222B24]">
                  {store.name}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {cartItems.length > 0 ? (
            <div className="rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3EAE4] pb-4">
                <div className="text-sm font-semibold text-[#222B24] tabular-nums">
                  Позицій у списку: {cartItems.length} · Куплено: {boughtCount}
                </div>

                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleCopyShoppingList}
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Скопійовано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Копіювати</span>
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
                    <span>Очистити</span>
                  </Button>
                </div>
              </div>

              <ul className="divide-y divide-[#E3EAE4]">
                {cartItems.map(({ product, quantity, lineTotalUah, checked }) => (
                  <li
                    key={product.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <button
                      type="button"
                      onClick={() => toggleChecked(product.id)}
                      aria-pressed={checked}
                      className="flex min-w-0 flex-1 items-center gap-3.5 text-left cursor-pointer"
                    >
                      <span
                        className={cn(
                          'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors',
                          checked
                            ? 'border-[#568362] bg-[#568362] text-white'
                            : 'border-[#C2D1C5] bg-[#FDFCFA]'
                        )}
                      >
                        {checked && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={cn(
                            'truncate text-sm font-medium transition-colors',
                            checked
                              ? 'text-[#768479] line-through'
                              : 'text-[#222B24]'
                          )}
                        >
                          {product.name}
                        </div>
                        <div className="text-xs text-[#5C695F] tabular-nums">
                          {product.category} · {product.unit} ·{' '}
                          {product.priceUah.toFixed(2).replace('.', ',')} ₴
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="flex items-center gap-1 rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] p-0.5">
                        <button
                          type="button"
                          aria-label={`Зменшити кількість: ${product.name}`}
                          onClick={() => setQuantity(product.id, quantity - 1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#222B24] hover:bg-[#EDF4EE] cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center text-xs font-semibold tabular-nums text-[#222B24]">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Збільшити кількість: ${product.name}`}
                          onClick={() => addItem(product.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#222B24] hover:bg-[#EDF4EE] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="w-20 text-right text-sm font-semibold tabular-nums text-[#568362]">
                        {lineTotalUah.toFixed(2).replace('.', ',')} ₴
                      </span>

                      <button
                        type="button"
                        aria-label={`Прибрати ${product.name} зі списку`}
                        onClick={() => removeItem(product.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#768479] transition-colors hover:bg-[#EDF4EE] hover:text-[#B94A3E] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/45 p-10 text-center">
              <ListChecks
                className="mx-auto h-9 w-9 text-[#568362]"
                aria-hidden="true"
              />
              <h2 className="mt-4 font-serif text-2xl font-semibold text-[#222B24]">
                Список покупок порожній
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#5C695F]">
                Пройдіть опитування «Що приготувати?», щоб ми автоматично розрахували продукти, яких бракує до ваших рецептів, або додайте товар вручну праворуч.
              </p>
              <div className="mt-6">
                <Button type="button" onClick={() => onNavigate('/cook')}>
                  Перейти до підбору рецептів
                </Button>
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-3xl border border-[#E3EAE4] bg-[#EDF4EE] p-6">
            <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
              Орієнтовний чек · {activeStore.name}
            </div>
            <div className="mt-2 font-serif text-3xl font-semibold tabular-nums text-[#222B24]">
              {subtotalUah.toFixed(2).replace('.', ',')} ₴
            </div>
            <p className="mt-1.5 text-xs text-[#5C695F] tabular-nums">
              Загалом у списку: {totalItemsCount} од. товарів. Ціна синхронізована з калькулятором бюджету.
            </p>
          </div>

          {availableToQuickAdd.length > 0 && (
            <div className="rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6">
              <h3 className="font-serif text-lg font-semibold text-[#222B24]">
                Додати продукт до списку
              </h3>
              <p className="mt-1 text-xs text-[#5C695F]">
                Оберіть продукт, щоб додати його з актуальною ціною в {activeStore.name}.
              </p>

              <div className="mt-4 space-y-3">
                <select
                  value={quickAddProductId || availableToQuickAdd[0]?.id}
                  onChange={(e) => setQuickAddProductId(e.target.value)}
                  aria-label="Обрати продукт для додавання у список покупок"
                  className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] px-3 text-sm text-[#222B24] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                >
                  {availableToQuickAdd.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} ({prod.unit}) — {prod.priceUah.toFixed(2)} ₴
                    </option>
                  ))}
                </select>

                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={handleQuickAdd}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Додати у список</span>
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
