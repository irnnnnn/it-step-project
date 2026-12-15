import { useSettings } from '@/src/context/SettingsContext';
import { ingredientSubstitutionRules } from '@/src/data/ingredientSubstitutionRules';
import { localizeRecipe } from '@/src/data/translations';
import type { RecipeSummary } from '@/src/types/navigation';

const rulesById = new Map(ingredientSubstitutionRules.map((rule) => [rule.id, rule]));

/** Confirmed substitutions of this variant, with any change to the steps the user must follow. */
export function AppliedSubstitutionNotes({ recipe, className }: { recipe: RecipeSummary; className?: string }) {
  const { language, t } = useSettings();
  const variant = recipe.ingredientVariant;
  if (!variant) return null;
  const original = localizeRecipe(variant.source, language).ingredients;
  const rows = Object.entries(variant.applied).flatMap(([index, id]) => {
    const rule = rulesById.get(id);
    return rule ? [{ index: Number(index), rule }] : [];
  });
  if (!rows.length) return null;
  return (
    <section aria-label={t('Підтверджені заміни', 'Confirmed substitutions')} className={className}>
      <div className="space-y-2 rounded-xl bg-[#EDF4EE] p-3 text-sm dark:bg-[#202A22]">
        {rows.map(({ index, rule }) => {
          const patched = Boolean(rule.patches?.[variant.source.id] ?? rule.patches?.['*']);
          const from = original[index]?.name ?? '';
          return (
            <div key={index}>
              <p className="font-semibold">{from} → {rule.name[language]}</p>
              {!patched && <p>{t(`У кроках, де згадано «${from}», використовуйте «${rule.name.uk}».`, `Where the steps mention “${from}”, use “${rule.name.en}”.`)}</p>}
              <p>{rule.instructions[language]}</p>
              {rule.method && <p className="font-medium">{rule.method[language]}</p>}
              {rule.safety && <p className="font-medium">{rule.safety[language]}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
