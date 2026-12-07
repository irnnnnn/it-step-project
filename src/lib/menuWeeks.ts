import { WEEK_DAYS } from '@/src/data/planner';
import type { MenuEntry, MealSlot } from '@/src/lib/mealPlan';
import type { WeekDayId } from '@/src/types/supermarket';

const dayMs = 86_400_000;
const kyivDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
});

function iso(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function currentMenuWeek(now = new Date()) {
  const date = new Date(kyivDate.format(now) + 'T00:00:00Z');
  return iso(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs);
}

export function isMenuWeek(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return date.getUTCDay() === 1 && iso(date.getTime()) === value;
}

export function menuDate(week: string, day: WeekDayId = 'mon'): Date {
  return new Date(Date.parse(week + 'T00:00:00Z') + WEEK_DAYS.findIndex(({ id }) => id === day) * dayMs);
}

export function shiftMenuWeek(week: string, count: number) {
  return iso(menuDate(week).getTime() + count * 7 * dayMs);
}

export function formatMenuWeek(week: string, language: 'uk' | 'en') {
  return new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).formatRange(menuDate(week), menuDate(week, 'sun'));
}

const slotKey = ({ day, meal }: MealSlot) => `${day}/${meal}`;

export function copyPreviousMenu(previous: readonly MenuEntry[], current: MenuEntry[], newId: () => string) {
  const occupied = new Set(current.map(slotKey));
  const slots = previous.filter((entry) => !occupied.has(slotKey(entry)));
  const ids = new Map(slots.map(({ id }) => [id, newId()]));
  const cooking = new Set(slots.filter(({ leftoverOf }) => !leftoverOf).map(({ id }) => id));
  const copies = slots.flatMap((entry): MenuEntry[] => {
    if (entry.leftoverOf && !cooking.has(entry.leftoverOf)) return [];
    return [{ ...entry, id: ids.get(entry.id)!, source: 'manual',
      substitutions: { ...entry.substitutions },
      ...(entry.leftoverOf && { leftoverOf: ids.get(entry.leftoverOf) }),
    }];
  });
  return copies.length ? [...current, ...copies] : current;
}
