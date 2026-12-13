import { useSettings } from '@/src/context/SettingsContext';
import { NUTRIENTS, type Nutrient } from '@/src/lib/recommendations';

const labels = {
  kcal: ['ккал', 'kcal'],
  proteinG: ['Б', 'P'],
  fatG: ['Ж', 'F'],
  carbsG: ['В', 'C'],
} as const;

export function RecipeGoalContribution({ nutrition, targets = [], partial = false, showAmounts = true }: {
  nutrition: Record<Nutrient, number> | null;
  targets?: readonly { key: Nutrient; percent: number }[];
  partial?: boolean;
  showAmounts?: boolean;
}) {
  const { language, t } = useSettings();
  const index = language === 'uk' ? 0 : 1;
  if (!nutrition || partial || NUTRIENTS.some((key) => !Number.isFinite(nutrition[key]))) {
    return <p className="text-xs text-muted-foreground">{t('КБЖВ потребує уточнення.', 'Nutrition totals need confirmation.')}</p>;
  }
  return <div className="text-xs text-muted-foreground">
    {showAmounts && <p>{t('На порцію, орієнтовно', 'Per serving, estimated')} · {NUTRIENTS.map((key) =>
      `${key === 'kcal' ? '' : labels[key][index] + ' '}${nutrition[key].toLocaleString(language, { maximumFractionDigits: 1 })} ${key === 'kcal' ? labels[key][index] : t('г', 'g')}`
    ).join(' · ')}</p>}
    {targets.length > 0 && <p>{t('Від добової цілі на порцію', 'Daily target contribution per serving')} · {
      targets.map(({ key, percent }) => `${labels[key][index]} ${percent}%`).join(' · ')
    }</p>}
  </div>;
}
