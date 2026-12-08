import { NUTRITION_GOAL_LABELS } from '@/src/lib/accountOptions';
import { useSettings } from '@/src/context/SettingsContext';
import type { UserPayload } from '@/src/lib/firebase/userSchema';
import { summarizeMenuNutrition } from '@/src/lib/menuNutrition';

const labels = {
  kcal: ['Калорії', 'Calories', 'ккал', 'kcal'],
  proteinG: ['Білки', 'Protein', 'г', 'g'],
  fatG: ['Жири', 'Fat', 'г', 'g'],
  carbsG: ['Вуглеводи', 'Carbs', 'г', 'g'],
} as const;

export function MenuNutritionGoals({ goals, rows, people }: {
  goals: UserPayload<'nutritionGoals'>;
  rows: Parameters<typeof summarizeMenuNutrition>[0];
  people: number;
}) {
  const { language, t } = useSettings();
  const targets = (Object.keys(labels) as Array<keyof typeof labels>).flatMap((key) =>
    goals[key] === null ? [] : [{ key, target: goals[key] }]);
  if ((!targets.length && !goals.goal) || !rows.length) return null;
  const summary = summarizeMenuNutrition(rows, people);
  const actual = summary.complete ? summary.dailyPerPerson : undefined;
  const format = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });
  return <section className="mt-3 rounded-2xl border border-border bg-card p-4" aria-label={t('Добові цілі', 'Daily targets')}>
    <h2 className="font-serif text-xl font-semibold">{t('Добові цілі', 'Daily targets')}</h2>
    {goals.goal && <p className="mt-1 text-sm font-medium">{NUTRITION_GOAL_LABELS[goals.goal][language]}</p>}
    <p className="mt-1 text-sm text-muted-foreground">{!targets.length
      ? t('Додайте добові значення у профілі, щоб порівняти їх із меню.', 'Set daily targets in your profile to compare them with your menu.')
      : actual
      ? t(`На одну людину за день. Днів із запланованими стравами: ${summary.plannedDays} із 7.`,
        `Per person per day. Based on ${summary.plannedDays} of 7 days with planned meals.`)
      : t('Не вистачає даних КБЖВ або кількості людей для зіставлення з цілями.',
        'Nutrition data or the household size is incomplete, so targets cannot be compared.')}</p>
    {targets.length > 0 && <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {targets.map(({ key, target }) => {
        const [uk, en, unitUk, unitEn] = labels[key];
        return <div key={key} className="min-w-0 rounded-xl bg-secondary px-3 py-2">
          <dt className="text-sm font-medium">{t(uk, en)}</dt>
          <dd className="text-sm tabular-nums">{actual ? `${format(actual[key])} / ` : ''}
            {format(target)} {t(unitUk, unitEn)}{actual && ` · ${Math.round(actual[key] / target * 100)}%`}
          </dd>
        </div>;
      })}
    </dl>}
  </section>;
}
