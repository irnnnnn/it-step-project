import { SlidersHorizontal } from 'lucide-react';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { MENU_DIFFICULTY, MENU_MODES, MENU_RUN_MODES, MENU_TIME_LIMITS, type MenuRunMode } from '@/src/lib/menuPreferences';
import { RECIPE_DIFFICULTIES } from '@/src/data/recipeCatalogLabels';

const field = 'mt-1 min-h-11 w-full rounded-lg border border-[#D2DDD4] bg-[#FDFCFA] px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A]';

/**
 * With runMode, the menu page also offers one-off strategies (quick, pantry). They apply to this session's auto-planning only:
 * the synced menu preferences keep one of the three stored modes.
 */
export function MenuPlanningControls({ runMode, onRunMode }: { runMode?: MenuRunMode; onRunMode?: (mode: MenuRunMode | undefined) => void } = {}) {
  const { t, language } = useSettings();
  const { menuPreferences, setMenuPreferences, excludedRecipeIds, clearMenuExclusions } = usePlanner();
  const labels = {
    economy: t('Економний', 'Economy'),
    balanced: t('Збалансований', 'Balanced'),
    variety: t('Максимально різноманітний', 'Most varied'),
    quick: t('Швидкий', 'Quick'),
    pantry: t('Максимально із запасів', 'Use pantry first'),
  };
  const modes = onRunMode ? MENU_RUN_MODES : MENU_MODES;
  return (
    <div className="space-y-3 rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] p-4 dark:border-[#3A4B3E] dark:bg-[#181F1A]">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">
          {t('Режим меню', 'Menu mode')}
          <select className={field} value={onRunMode ? runMode ?? menuPreferences.mode : menuPreferences.mode} onChange={(event) => {
            const mode = MENU_MODES.find((value) => value === event.target.value);
            if (mode) {
              setMenuPreferences((previous) => ({ ...previous, mode }));
              onRunMode?.(undefined);
            } else {
              onRunMode?.(MENU_RUN_MODES.find((value) => value === event.target.value));
            }
          }}>
            {modes.map((mode) => <option key={mode} value={mode}>{labels[mode]}</option>)}
          </select>
          {runMode === 'quick' && <span className="mt-1 block text-xs font-normal text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Спершу коротші й простіші рецепти. Діє для підбору в цьому сеансі.', 'Shorter, simpler recipes first. Applies to auto-planning in this session.')}
          </span>}
          {runMode === 'pantry' && <span className="mt-1 block text-xs font-normal text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Спершу страви з наявних продуктів і тих, у яких скоро спливає термін. Діє для підбору в цьому сеансі.',
              'Dishes with pantry items first, especially ones expiring soon. Applies to auto-planning in this session.')}
          </span>}
        </label>
        <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg bg-[#EDF4EE] p-2.5 text-sm dark:bg-[#202A22] sm:self-end">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#568362]" checked={menuPreferences.useLeftovers}
            onChange={(event) => {
              const useLeftovers = event.target.checked;
              setMenuPreferences((previous) => ({ ...previous, useLeftovers }));
            }} />
          <span>
            <span>{t('Готувати на декілька днів', 'Cook for several days')}</span>
            <span className="mt-0.5 block text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t('Додаткові порції з однієї партії на наступні дні.', 'Extra servings from one batch for later days.')}
            </span>
          </span>
        </label>
      </div>
      <details className="rounded-lg border border-[#E3EAE4] p-2.5 dark:border-[#3A4B3E]">
        <summary className="cursor-pointer text-sm font-medium">
          <SlidersHorizontal className="mr-2 inline size-4 text-[#568362]" aria-hidden="true" />
          {t('Час і складність', 'Time and difficulty')}
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-sm">{t('Загальний час до', 'Total time up to')}
            <select className={field} value={menuPreferences.maxMinutes} onChange={(event) => {
              const maxMinutes = MENU_TIME_LIMITS.find((value) => value === Number(event.target.value));
              if (maxMinutes !== undefined) setMenuPreferences((previous) => ({ ...previous, maxMinutes }));
            }}>
              {MENU_TIME_LIMITS.map((value) => <option key={value} value={value}>
                {value ? `${value} ${t('хв', 'min')}` : t('Без обмеження', 'No limit')}
              </option>)}
            </select>
          </label>
          <label className="text-sm">{t('Максимальна складність', 'Maximum difficulty')}
            <select className={field} value={menuPreferences.maxDifficulty} onChange={(event) => {
              const maxDifficulty = (Object.keys(MENU_DIFFICULTY) as (keyof typeof MENU_DIFFICULTY)[])
                .find((value) => value === event.target.value);
              if (maxDifficulty) setMenuPreferences((previous) => ({ ...previous, maxDifficulty }));
            }}>
              <option value="easy">{RECIPE_DIFFICULTIES.easy[language]}</option>
              <option value="medium">{RECIPE_DIFFICULTIES.medium[language]}</option>
              <option value="hard">{t('Будь-яка', 'Any difficulty')}</option>
            </select>
          </label>
        </div>
      </details>
      {excludedRecipeIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{t(`Виключено з автопідбору — ${excludedRecipeIds.length}`, `Excluded from auto-planning — ${excludedRecipeIds.length}`)}</span>
        <button type="button" className="cursor-pointer font-semibold underline underline-offset-2" onClick={clearMenuExclusions}>
          {t('Скинути виключення', 'Clear dish exclusions')}
        </button>
      </div>}
    </div>
  );
}
