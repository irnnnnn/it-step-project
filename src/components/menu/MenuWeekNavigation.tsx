import { CalendarDays, ChevronLeft, ChevronRight, Copy, LayoutList } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { currentMenuWeek, formatMenuWeek, isMenuWeek, shiftMenuWeek } from '@/src/lib/menuWeeks';

export type MenuView = 'week' | 'day' | 'list';

export function MenuWeekNavigation({ week, view, canCopy, onWeek, onView, onCopy }: {
  week: string;
  view: MenuView;
  canCopy: boolean;
  onWeek: (week: string) => void;
  onView: (view: MenuView) => void;
  onCopy: () => void;
}) {
  const { language, t } = useSettings();
  const previous = shiftMenuWeek(week, -1);
  const next = shiftMenuWeek(week, 1);
  const current = currentMenuWeek();
  const views = [
    { id: 'week', label: t('Тиждень', 'Week'), icon: CalendarDays },
    { id: 'day', label: t('День', 'Day'), icon: undefined },
    { id: 'list', label: t('Список', 'List'), icon: LayoutList },
  ] as const;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] p-3 dark:border-[#3A4B3E] dark:bg-[#181F1A]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-1" role="group" aria-label={t('Вибрати тиждень', 'Choose week')}>
          <Button type="button" variant="outline" size="icon" disabled={!isMenuWeek(previous)} aria-label={t('Попередній тиждень', 'Previous week')} onClick={() => onWeek(previous)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="px-1 text-center text-sm font-semibold tabular-nums" aria-live="polite">{formatMenuWeek(week, language)}</span>
          <Button type="button" variant="outline" size="icon" disabled={!isMenuWeek(next)} aria-label={t('Наступний тиждень', 'Next week')} onClick={() => onWeek(next)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        {week !== current && <Button type="button" variant="secondary" size="sm" onClick={() => onWeek(current)}>{t('Поточний тиждень', 'This week')}</Button>}
        {canCopy && <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 max-w-full whitespace-normal text-left"
          onClick={onCopy}>
          <Copy aria-hidden="true" />{t('Копіювати попередній тиждень', 'Copy previous week')}
        </Button>}
      </div>
      <div role="group" aria-label={t('Режим перегляду', 'Menu view')} className="inline-flex max-w-full gap-1 rounded-xl bg-[#EDF4EE] p-1 dark:bg-[#202A22]">
        {views.map(({ id, icon: Icon, label }) => <Button key={id} type="button" size="sm" variant={view === id ? 'default' : 'ghost'}
          className="px-2.5 sm:px-3" aria-pressed={view === id} onClick={() => onView(id)}>
          {Icon && <Icon className="hidden sm:inline" aria-hidden="true" />}{label}
        </Button>)}
      </div>
    </div>
  );
}
