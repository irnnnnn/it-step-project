import { useId } from 'react';
import { Apple, CalendarDays, Carrot, ChevronDown, Croissant, Fish, Leaf, Milk, Pencil, Trash2, Wheat } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { useSettings } from '@/src/context/SettingsContext';
import { formatPantryQuantity, PANTRY_UNITS, type PantryStock } from '@/src/data/pantryStock';
import type { groupPantryItems } from '@/src/lib/pantryCatalog';
import { isPantryExpired, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { formatPantryLotTotals, summarizePantryLots, type PantryLot } from '@/src/lib/pantryLots';
import { cn } from '@/src/lib/utils';
import type { HomePantryCategoryId } from '@/src/types/supermarket';

const categoryIcons = { meat: Fish, vegetables: Carrot, fruits: Apple, bread: Croissant, dairy: Milk, pantry: Wheat, seasonings: Leaf };

interface PantryStockGroupsProps {
  groups: ReturnType<typeof groupPantryItems>;
  pantryStock: Readonly<Record<string, PantryStock>>;
  collapsed: readonly HomePantryCategoryId[];
  compact?: boolean;
  onToggleCategory: (category: HomePantryCategoryId) => void;
  onEdit: (id: string, trigger: HTMLButtonElement) => void;
  onRemove: (id: string) => void;
  day?: string;
  lotGroups?: ReadonlyMap<string, readonly PantryLot[]>;
  onLots?: (id: string, trigger: HTMLButtonElement) => void;
  details?: Readonly<Record<string, PantryProductDetails>>;
  onDates?: (id: string, trigger: HTMLButtonElement) => void;
}

export function PantryStockGroups({
  groups, pantryStock, collapsed, compact = false, onToggleCategory, onEdit, onRemove, details, onDates, day, lotGroups, onLots,
}: PantryStockGroupsProps) {
  const { language, t } = useSettings();
  const listId = useId();
  const CategoryHeading = compact ? 'h3' : 'h2';

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {groups.map(({ id, label, items }) => {
        const Icon = categoryIcons[id];
        const open = !collapsed.includes(id);
        return (
          <section key={id} className="min-w-0 overflow-hidden rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D]">
            <CategoryHeading>
              <button type="button" aria-expanded={open} aria-controls={`${listId}-${id}`}
                onClick={() => onToggleCategory(id)}
                className={cn(compact ? 'min-h-11' : 'min-h-13', "flex w-full cursor-pointer items-center gap-2.5 bg-[#EDF4EE]/75 px-3.5 text-left text-sm font-semibold hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#568362] dark:bg-[#202A22] dark:hover:bg-[#29362C] sm:px-4")}>
                <Icon className="size-4 shrink-0 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
                <span className="min-w-0 flex-1">{label}</span>
                <span className="rounded-md bg-[#FDFCFA] px-1.5 py-0.5 text-xs tabular-nums text-[#5C695F] dark:bg-[#181F1A] dark:text-[#A9B8AC]">{items.length}</span>
                <ChevronDown className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </CategoryHeading>
            <ul id={`${listId}-${id}`} hidden={!open}
              className="divide-y divide-[#E3EAE4] border-t border-[#E3EAE4] px-3 dark:divide-[#2A372D] dark:border-[#2A372D] sm:px-4">
              {open && items.map((item) => {
                const stock = pantryStock[item.id];
                const info = details?.[item.id];
                const lots = lotGroups?.get(item.id);
                const summary = day && lots ? summarizePantryLots(lots, day) : null;
                const measured = summary && summary.count > 1 ? formatPantryLotTotals(summary, language) : '';
                const usable = summary && summary.expiredCount > 0 ? formatPantryLotTotals(summary, language, 'usable') : '';
                const edit = t(`Редагувати · ${item.label}`, `Edit · ${item.label}`);
                const removeLabel = t(`Видалити · ${item.label}`, `Remove · ${item.label}`);
                return (
                  <li key={item.id} className={cn('flex min-w-0 items-center gap-1',
                    compact ? 'min-h-12 py-0.5 scroll-mb-32' : 'min-h-14 gap-2 py-1.5')}>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">{item.label}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
                        {measured || (stock.quantity === null ? (compact ? t('Уточнити кількість', 'Confirm quantity') : t('Кількість не вказано', 'Quantity not specified'))
                          : `${formatPantryQuantity(stock.quantity, language)} ${PANTRY_UNITS[stock.unit][language]}`)}
                      </p>
                      {summary && <p className="text-xs text-muted-foreground">
                        {t(`Партій: ${summary.count}`, `Lots: ${summary.count}`)}
                        {summary.expiredCount > 0 && ` · ${t('Є прострочені', 'Some expired')}`}
                        {summary.unknownQuantity > 0 && measured && ` · ${t('Є невідомі залишки', 'Some amounts unknown')}`}
                      </p>}
                      {usable &&
                        <p className="text-xs text-muted-foreground">{t('Без прострочених ·', 'Excluding expired ·')} {usable}</p>}
                      {info?.expiresOn && <p className="text-xs text-muted-foreground">
                        {day && isPantryExpired(info.expiresOn, day) ? t('Термін минув ·', 'Expired ·') : t('До', 'Expires')} {info.expiresOn}
                      </p>}
                      {info?.openedOn && <p className="text-xs text-muted-foreground">{t('Відкрито', 'Opened')} {info.openedOn}</p>}
                    </div>
                    {onLots && (lots || !onDates) && <Button type="button" variant="ghost" size="icon" aria-haspopup="dialog"
                      aria-label={t(`Партії · ${item.label}`, `Lots · ${item.label}`)} onClick={(event) => onLots(item.id, event.currentTarget)}>
                      <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                    </Button>}
                    {!lots && onDates && <Button type="button" variant="ghost" size="icon" aria-haspopup="dialog"
                      aria-label={t(`Дати · ${item.label}`, `Dates · ${item.label}`)} onClick={(event) => onDates(item.id, event.currentTarget)}>
                      <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                    </Button>}
                    {!lots && <><Button type="button" variant="ghost" size="icon" aria-label={edit} title={edit} aria-haspopup="dialog"
                      onClick={(event) => onEdit(item.id, event.currentTarget)}>
                      <Pencil className="size-4 text-[#487253] dark:text-[#9AC9A6]" aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={removeLabel} title={removeLabel}
                      className="hover:bg-[#F6EAE6] dark:hover:bg-[#382622]" onClick={() => onRemove(item.id)}>
                      <Trash2 className="size-4 text-[#8E4234] dark:text-[#F0A698]" aria-hidden="true" />
                    </Button></>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
