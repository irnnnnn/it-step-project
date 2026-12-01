import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Apple,
  Baby,
  CalendarDays,
  Check,
  Coffee,
  CookingPot,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Store,
  User,
  Users,
  Utensils,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import {
  KITCHEN_APPLIANCES,
  MEAL_OPTIONS,
  WEEK_DAYS,
} from '@/src/data/planner';
import {
  localizeAppliance,
  localizeMeal,
  localizeStore,
  localizeWeekDay,
} from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute, DemoRecipe } from '@/src/types/navigation';
import type {
  AllergenId,
  DietStyleId,
  DinersState,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  RecipeVibeId,
  SupermarketId,
  WeekDayId,
} from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { SupermarketLogo } from '@/src/components/cook/SupermarketLogo';
import { DietStep, RecipeVibeStep } from '@/src/components/cook/DietAndStyleSteps';
import {
  AllergiesStep,
  DislikesStep,
} from '@/src/components/cook/AllergiesAndDislikesSteps';
import { HomePantryStep } from '@/src/components/cook/HomePantryStep';
import {
  BudgetStep,
  SummaryStep,
} from '@/src/components/cook/BudgetAndSummaryStep';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { cn } from '@/src/lib/utils';

type PlannerStepId =
  | 'supermarket'
  | 'diners'
  | 'schedule'
  | 'kitchen'
  | 'diet'
  | 'vibes'
  | 'allergies'
  | 'dislikes'
  | 'pantry'
  | 'budget'
  | 'summary';

interface CookPlannerPageProps {
  onNavigate: (route: AppRoute) => void;
}

function MealIcon({ id }: { id: MealTypeId }) {
  switch (id) {
    case 'breakfast':
      return <Coffee className="h-5 w-5" aria-hidden="true" />;
    case 'lunch':
      return <Utensils className="h-5 w-5" aria-hidden="true" />;
    case 'dinner':
      return <Moon className="h-5 w-5" aria-hidden="true" />;
    case 'snack':
      return <Apple className="h-5 w-5" aria-hidden="true" />;
  }
}

const PLANNER_STEPS: { id: PlannerStepId; ukTitle: string; enTitle: string }[] = [
  { id: 'supermarket', ukTitle: 'Вибір супермаркету', enTitle: 'Choose supermarket' },
  { id: 'diners', ukTitle: 'Хто буде їсти', enTitle: 'Who is eating' },
  { id: 'schedule', ukTitle: 'Прийоми їжі та дні', enTitle: 'Meals & week days' },
  { id: 'kitchen', ukTitle: 'Техніка на кухні', enTitle: 'Kitchen appliances' },
  { id: 'diet', ukTitle: 'Стиль харчування', enTitle: 'Eating style' },
  { id: 'vibes', ukTitle: 'Вподобання страв', enTitle: 'Recipe vibe' },
  { id: 'allergies', ukTitle: 'Алергени', enTitle: 'Allergies' },
  { id: 'dislikes', ukTitle: 'Нелюблені продукти', enTitle: 'Disliked foods' },
  { id: 'pantry', ukTitle: 'Продукти вдома', enTitle: 'Home pantry' },
  { id: 'budget', ukTitle: 'Бюджет на тиждень', enTitle: 'Weekly budget' },
  { id: 'summary', ukTitle: 'Рецепти та список покупок', enTitle: 'Recipes & shopping list' },
];

export function CookPlannerPage({ onNavigate }: CookPlannerPageProps) {
  const { language, t } = useSettings();
  const [activeStep, setActiveStep] = useState<PlannerStepId>('supermarket');
  const {
    selectedStoreId,
    setSelectedStoreId,
    selectedStore,
    pantryIds,
    togglePantryId,
    setPantryIds,
  } = useCart();

  const [diners, setDiners] = useState<DinersState>({ adults: 2, children: 0 });
  const [selectedMeals, setSelectedMeals] = useState<MealTypeId[]>([
    'lunch',
    'dinner',
  ]);
  const [selectedDays, setSelectedDays] = useState<WeekDayId[]>([
    'mon',
    'wed',
    'fri',
  ]);
  const [selectedAppliances, setSelectedAppliances] = useState<
    KitchenApplianceId[]
  >(['stove', 'oven']);
  const [selectedDiet, setSelectedDiet] = useState<DietStyleId>('no_limits');
  const [selectedVibes, setSelectedVibes] = useState<RecipeVibeId[]>([
    'home_classic',
  ]);
  const [selectedAllergens, setSelectedAllergens] = useState<AllergenId[]>([]);
  const [selectedDislikes, setSelectedDislikes] = useState<DislikedFoodId[]>([]);
  const [weeklyBudget, setWeeklyBudget] = useState<number>(3500);
  const [activeRecipe, setActiveRecipe] = useState<DemoRecipe | null>(null);

  const currentStepIndex = PLANNER_STEPS.findIndex(
    (step) => step.id === activeStep
  );
  const currentStepMeta = PLANNER_STEPS[currentStepIndex] ?? PLANNER_STEPS[0];
  const stepTitle =
    language === 'uk' ? currentStepMeta.ukTitle : currentStepMeta.enTitle;
  const progressPercent = Math.round(
    ((currentStepIndex + 1) / PLANNER_STEPS.length) * 100
  );

  const goToStep = (step: PlannerStepId) => {
    setActiveStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectStore = (storeId: SupermarketId) => {
    setSelectedStoreId(storeId);
  };

  const updateDiners = (key: keyof DinersState, delta: number) => {
    setDiners((prev) => ({
      ...prev,
      [key]: Math.max(0, Math.min(12, prev[key] + delta)),
    }));
  };

  const toggleItem = <T extends string>(
    list: T[],
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    value: T
  ) => {
    setter(
      list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value]
    );
  };

  const totalPeople = diners.adults + diners.children;
  const effectivePortions = Math.max(
    1,
    Math.round(diners.adults + diners.children * 0.6)
  );

  const localizedStores = SUPERMARKETS.map((s) => localizeStore(s, language));
  const localizedSelectedStore = selectedStore
    ? localizeStore(selectedStore, language)
    : null;
  const localizedMeals = MEAL_OPTIONS.map((m) => localizeMeal(m, language));
  const localizedDays = WEEK_DAYS.map((d) => localizeWeekDay(d, language));
  const localizedAppliances = KITCHEN_APPLIANCES.map((a) =>
    localizeAppliance(a, language)
  );

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('На головну', 'Back to Home')}</span>
          </button>

          {currentStepIndex > 0 && (
            <button
              type="button"
              onClick={() => goToStep('supermarket')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Почати опитування знову', 'Restart planner')}</span>
            </button>
          )}
        </div>

        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl">
          {t('Що приготувати?', 'What to cook?')}
        </h1>

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="font-medium text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
              {t('Крок', 'Step')} {currentStepIndex + 1} {t('із', 'of')}{' '}
              {PLANNER_STEPS.length}
              <span
                aria-hidden="true"
                className="mx-2 text-[#C2D1C5] dark:text-[#3A4B3E]"
              >
                ·
              </span>
              <span className="text-[#568362] dark:text-[#82B38E]">
                {stepTitle}
              </span>
            </span>
            <span className="font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">
              {progressPercent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={t(
              'Прогрес проходження опитування',
              'Planner progress bar'
            )}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF4EE] dark:bg-[#202A22]"
          >
            <div
              className="h-full rounded-full bg-[#568362] dark:bg-[#639470] transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeStep}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeStep === 'supermarket' && (
            <div className="mt-10 space-y-8">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
                  {t(
                    'Який супермаркет ви обираєте?',
                    'Which supermarket do you prefer?'
                  )}
                </h2>
                <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
                  {t(
                    'Оберіть мережу супермаркетів — за її орієнтовними актуальними цінами ми підрахуємо вартість продуктів, яких бракує для рецептів, точно під ваш бюджет.',
                    'Choose a grocery chain — we will use its estimated retail prices to calculate missing ingredients precisely within your budget.'
                  )}
                </p>

                <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {localizedStores.map((store) => {
                    const isSelected = store.id === selectedStoreId;
                    return (
                      <button
                        key={store.id}
                        type="button"
                        onClick={() => handleSelectStore(store.id)}
                        aria-pressed={isSelected}
                        className={cn(
                          'group relative flex flex-col items-center justify-center gap-3 rounded-2xl border px-4 py-6 text-center transition-all duration-200 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                          isSelected
                            ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] -translate-y-0.5'
                            : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] hover:border-[#7DA988] dark:hover:border-[#639470] hover:bg-[#EDF4EE]/40 dark:hover:bg-[#202A22]/60'
                        )}
                      >
                        {isSelected && (
                          <span className="step-check-pop absolute right-3 top-3 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#568362] dark:bg-[#639470] text-white">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}

                        <SupermarketLogo id={store.id} />

                        <div>
                          <div className="text-base font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                            {store.name}
                          </div>
                          <div className="mt-0.5 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                            {store.tagline}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#EDF4EE] dark:bg-[#202A22] p-5 sm:flex-row sm:items-center sm:p-6">
                <div className="flex items-center gap-2.5 text-sm text-[#222B24] dark:text-[#F1F5F1]">
                  <Store
                    className="h-4 w-4 text-[#568362] dark:text-[#82B38E]"
                    aria-hidden="true"
                  />
                  {localizedSelectedStore ? (
                    <span>
                      {t('Обраний супермаркет:', 'Selected supermarket:')}{' '}
                      <strong>{localizedSelectedStore.name}</strong>{' '}
                      {t(
                        '(розрахунок за актуальними цінами мережі)',
                        '(calculated with store prices)'
                      )}
                    </span>
                  ) : (
                    <span className="text-[#5C695F] dark:text-[#A9B8AC]">
                      {t(
                        'Оберіть один із супермаркетів вище, щоб перейти далі.',
                        'Pick one of the supermarkets above to continue.'
                      )}
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  size="lg"
                  disabled={!localizedSelectedStore}
                  onClick={() => goToStep('diners')}
                >
                  <span>{t('Далі: Хто буде їсти?', 'Next: Who is eating?')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {activeStep === 'diners' && (
            <div className="mt-10 space-y-10">
              <div className="max-w-2xl">
                <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
                  {t('Хто буде їсти?', 'Who will be eating?')}
                </h2>
                <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
                  {t(
                    'Вкажіть кількість дорослих і дітей, щоб розрахувати потрібний розмір порцій.',
                    'Set the number of adults and children so we can size portions accurately.'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-6 sm:p-8">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]">
                      <User className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                        {t('Дорослі', 'Adults')}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                        {t(
                          'Повноцінні домашні порції для дорослих членів родини чи гостей.',
                          'Full home-cooked servings for adults and guests.'
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E3EAE4] dark:border-[#2A372D] pt-5">
                    <span className="text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC]">
                      {t('Кількість осіб', 'Adults count')}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={t(
                          'Зменшити кількість дорослих',
                          'Decrease adults'
                        )}
                        onClick={() => updateDiners('adults', -1)}
                        disabled={diners.adults <= 0}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] active:scale-95 disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="w-10 text-center font-serif text-2xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                        {diners.adults}
                      </span>
                      <button
                        type="button"
                        aria-label={t(
                          'Збільшити кількість дорослих',
                          'Increase adults'
                        )}
                        onClick={() => updateDiners('adults', 1)}
                        disabled={diners.adults >= 12}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] active:scale-95 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-6 sm:p-8">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]">
                      <Baby className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                        {t('Діти', 'Children')}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                        {t(
                          'Менші порції та ніжні, збалансовані домашні поєднання для дітей.',
                          'Lighter child-sized portions and gentle family combinations.'
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E3EAE4] dark:border-[#2A372D] pt-5">
                    <span className="text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC]">
                      {t('Кількість дітей', 'Children count')}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={t(
                          'Зменшити кількість дітей',
                          'Decrease children'
                        )}
                        onClick={() => updateDiners('children', -1)}
                        disabled={diners.children <= 0}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] active:scale-95 disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="w-10 text-center font-serif text-2xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                        {diners.children}
                      </span>
                      <button
                        type="button"
                        aria-label={t(
                          'Збільшити кількість дітей',
                          'Increase children'
                        )}
                        onClick={() => updateDiners('children', 1)}
                        disabled={diners.children >= 12}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] active:scale-95 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
                <div className="flex items-center gap-3">
                  <Users
                    className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                    aria-hidden="true"
                  />
                  <div className="text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
                    {language === 'uk' ? (
                      <>
                        Разом за столом: <strong>{diners.adults}</strong> дорослих і{' '}
                        <strong>{diners.children}</strong> дітей ({effectivePortions}{' '}
                        порцій)
                      </>
                    ) : (
                      <>
                        At the table: <strong>{diners.adults}</strong> adults &{' '}
                        <strong>{diners.children}</strong> children ({effectivePortions}{' '}
                        servings)
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    className="bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/80 dark:hover:bg-[#181F1A]/80"
                    onClick={() => goToStep('supermarket')}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('Назад', 'Back')}</span>
                  </Button>

                  <Button
                    type="button"
                    size="lg"
                    disabled={totalPeople === 0}
                    onClick={() => goToStep('schedule')}
                  >
                    <span>{t('Далі: Прийоми їжі', 'Next: Meal schedule')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {activeStep === 'schedule' && (
            <div className="mt-10 space-y-12">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
                  {t('Які прийоми їжі?', 'Which meals are you planning?')}
                </h2>
                <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
                  {t(
                    'Можна обрати один або кілька варіантів, на які ви хочете підібрати рецепти.',
                    'Choose one or more meal slots you want recipes matched for.'
                  )}
                </p>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {localizedMeals.map((meal) => {
                    const isSelected = selectedMeals.includes(meal.id);
                    return (
                      <button
                        key={meal.id}
                        type="button"
                        onClick={() =>
                          toggleItem(selectedMeals, setSelectedMeals, meal.id)
                        }
                        aria-pressed={isSelected}
                        className={cn(
                          'relative flex flex-col items-start gap-3 rounded-2xl border p-5 text-left transition-all duration-200 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                          isSelected
                            ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] -translate-y-0.5'
                            : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] hover:border-[#7DA988] dark:hover:border-[#639470] hover:bg-[#EDF4EE]/40 dark:hover:bg-[#202A22]/60'
                        )}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span
                            className={cn(
                              'inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors',
                              isSelected
                                ? 'bg-[#568362] dark:bg-[#639470] text-white'
                                : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]'
                            )}
                          >
                            <MealIcon id={meal.id} />
                          </span>

                          {isSelected && (
                            <span className="step-check-pop inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#568362] dark:bg-[#639470] text-white">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                            {meal.label}
                          </div>
                          <p className="mt-1 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                            {meal.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#E3EAE4] dark:border-[#2A372D] pt-10">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
                      {t(
                        'По яких днях плануєш готувати?',
                        'Which days do you plan to cook?'
                      )}
                    </h2>
                    <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
                      {t(
                        'Оберіть потрібні дні тижня (можна вибрати кілька варіантів).',
                        'Select individual days of the week as needed.'
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-sm font-medium">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDays(WEEK_DAYS.map((day) => day.id))
                      }
                      className="text-[#568362] dark:text-[#82B38E] hover:text-[#487253] dark:hover:text-[#9AC9A6] cursor-pointer"
                    >
                      {t('Обрати всі', 'Select all')}
                    </button>
                    <span
                      aria-hidden="true"
                      className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                    >
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedDays([])}
                      className="text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1] cursor-pointer"
                    >
                      {t('Очистити', 'Clear')}
                    </button>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                  {localizedDays.map((day) => {
                    const isSelected = selectedDays.includes(day.id);
                    return (
                      <button
                        key={day.id}
                        type="button"
                        onClick={() =>
                          toggleItem(selectedDays, setSelectedDays, day.id)
                        }
                        aria-pressed={isSelected}
                        className={cn(
                          'relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-3 py-4 text-center transition-all duration-200 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                          isSelected
                            ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1]'
                            : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#5C695F] dark:text-[#A9B8AC] hover:border-[#7DA988] dark:hover:border-[#639470] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
                        )}
                      >
                        <span
                          className={cn(
                            'font-serif text-lg font-semibold',
                            isSelected
                              ? 'text-[#568362] dark:text-[#82B38E]'
                              : 'text-[#222B24] dark:text-[#F1F5F1]'
                          )}
                        >
                          {day.shortLabel}
                        </span>
                        <span className="text-xs font-medium">{day.fullLabel}</span>
                        {isSelected && (
                          <span className="step-check-pop mt-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#568362] dark:bg-[#639470] text-white">
                            <Check className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
                <div className="flex items-center gap-3 text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
                  <CalendarDays
                    className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                    aria-hidden="true"
                  />
                  <span>
                    {t('Обрано прийомів їжі:', 'Meals selected:')}{' '}
                    <strong>{selectedMeals.length}</strong> ·{' '}
                    {t('Днів тижня:', 'Days selected:')}{' '}
                    <strong>{selectedDays.length}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    className="bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/80 dark:hover:bg-[#181F1A]/80"
                    onClick={() => goToStep('diners')}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('Назад', 'Back')}</span>
                  </Button>

                  <Button
                    type="button"
                    size="lg"
                    disabled={selectedMeals.length === 0 || selectedDays.length === 0}
                    onClick={() => goToStep('kitchen')}
                  >
                    <span>
                      {t('Далі: Що є на кухні?', 'Next: Kitchen appliances')}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {activeStep === 'kitchen' && (
            <div className="mt-10 space-y-10">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
                    {t('Що є на кухні?', 'What’s in your kitchen?')}
                  </h2>
                  <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
                    {t(
                      'Натискайте на побутову техніку, яка є у вас вдома, щоб ми підбирали зручні рецепти.',
                      'Tap the kitchen appliances you own so we only suggest practical cooking methods.'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-sm font-medium shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedAppliances(KITCHEN_APPLIANCES.map((a) => a.id))
                    }
                    className="text-[#568362] dark:text-[#82B38E] hover:text-[#487253] dark:hover:text-[#9AC9A6] cursor-pointer"
                  >
                    {t('Обрати все', 'Select all')}
                  </button>
                  <span
                    aria-hidden="true"
                    className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                  >
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedAppliances([])}
                    className="text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1] cursor-pointer"
                  >
                    {t('Очистити', 'Clear')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {localizedAppliances.map((appliance) => {
                  const isSelected = selectedAppliances.includes(appliance.id);
                  return (
                    <button
                      key={appliance.id}
                      type="button"
                      onClick={() =>
                        toggleItem(
                          selectedAppliances,
                          setSelectedAppliances,
                          appliance.id
                        )
                      }
                      aria-pressed={isSelected}
                      className={cn(
                        'group relative flex flex-col overflow-hidden rounded-3xl border text-left transition-all duration-200 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                        isSelected
                          ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE]/75 dark:bg-[#202A22] -translate-y-0.5'
                          : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] hover:border-[#7DA988] dark:hover:border-[#639470]'
                      )}
                    >
                      <div className="relative w-full p-3 pb-0">
                        <FoodImage
                          src={appliance.imageSrc}
                          alt={appliance.imageAlt}
                          aspectClassName="aspect-[4/3]"
                          className="rounded-2xl"
                        />
                        <span
                          className={cn(
                            'absolute right-6 top-6 inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors',
                            isSelected
                              ? 'step-check-pop border-[#568362] dark:border-[#639470] bg-[#568362] dark:bg-[#639470] text-white'
                              : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA]/95 dark:bg-[#181F1A]/95 text-[#5C695F] dark:text-[#A9B8AC]'
                          )}
                        >
                          {isSelected ? (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                      </div>

                      <div className="p-5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                            {appliance.name}
                          </h3>
                          <span
                            className={cn(
                              'text-xs font-semibold',
                              isSelected
                                ? 'text-[#568362] dark:text-[#82B38E]'
                                : 'text-[#768479] dark:text-[#839387]'
                            )}
                          >
                            {isSelected
                              ? t('Є на кухні', 'In kitchen')
                              : t('Додати', 'Add')}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                          {appliance.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
                <div className="flex items-center gap-3 text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
                  <CookingPot
                    className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                    aria-hidden="true"
                  />
                  <span>
                    {t('Обрано техніки:', 'Selected appliances:')}{' '}
                    <strong>{selectedAppliances.length}</strong> {t('із', 'of')}{' '}
                    {KITCHEN_APPLIANCES.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    className="bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/80 dark:hover:bg-[#181F1A]/80"
                    onClick={() => goToStep('schedule')}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('Назад', 'Back')}</span>
                  </Button>

                  <Button
                    type="button"
                    size="lg"
                    onClick={() => goToStep('diet')}
                  >
                    <span>
                      {t('Далі: Стиль харчування', 'Next: Eating style')}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {activeStep === 'diet' && (
            <DietStep
              selectedDiet={selectedDiet}
              onSelectDiet={setSelectedDiet}
              onBack={() => goToStep('kitchen')}
              onNext={() => goToStep('vibes')}
            />
          )}

          {activeStep === 'vibes' && (
            <RecipeVibeStep
              selectedVibes={selectedVibes}
              onToggleVibe={(vibe) =>
                toggleItem(selectedVibes, setSelectedVibes, vibe)
              }
              onBack={() => goToStep('diet')}
              onNext={() => goToStep('allergies')}
            />
          )}

          {activeStep === 'allergies' && (
            <AllergiesStep
              selectedAllergens={selectedAllergens}
              onToggleAllergen={(id) =>
                toggleItem(selectedAllergens, setSelectedAllergens, id)
              }
              onClearAllergens={() => setSelectedAllergens([])}
              onBack={() => goToStep('vibes')}
              onNext={() => goToStep('dislikes')}
            />
          )}

          {activeStep === 'dislikes' && (
            <DislikesStep
              selectedDislikes={selectedDislikes}
              onToggleDislike={(id) =>
                toggleItem(selectedDislikes, setSelectedDislikes, id)
              }
              onClearDislikes={() => setSelectedDislikes([])}
              onBack={() => goToStep('allergies')}
              onNext={() => goToStep('pantry')}
            />
          )}

          {activeStep === 'pantry' && (
            <HomePantryStep
              selectedPantryIds={pantryIds}
              onTogglePantryItem={togglePantryId}
              onClearPantry={() => setPantryIds([])}
              onBack={() => goToStep('dislikes')}
              onNext={() => goToStep('budget')}
            />
          )}

          {activeStep === 'budget' && (
            <BudgetStep
              weeklyBudget={weeklyBudget}
              onChangeBudget={setWeeklyBudget}
              diners={diners}
              daysCount={selectedDays.length}
              mealsCount={selectedMeals.length}
              pantryCount={pantryIds.length}
              onBack={() => goToStep('pantry')}
              onCalculate={() => goToStep('summary')}
            />
          )}

          {activeStep === 'summary' && (
            <SummaryStep
              selectedStore={selectedStore}
              diners={diners}
              selectedMeals={selectedMeals}
              selectedDays={selectedDays}
              selectedAppliances={selectedAppliances}
              selectedDiet={selectedDiet}
              selectedVibes={selectedVibes}
              selectedAllergens={selectedAllergens}
              selectedDislikes={selectedDislikes}
              selectedPantryIds={pantryIds}
              weeklyBudget={weeklyBudget}
              onSelectRecipe={setActiveRecipe}
              onGoToStoreStep={() => goToStep('supermarket')}
              onBackToBudget={() => goToStep('budget')}
              onBackToPantry={() => goToStep('pantry')}
              onOpenShoppingList={() => onNavigate('/shopping-list')}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <RecipeStepsDialog
        recipe={activeRecipe}
        open={activeRecipe !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRecipe(null);
        }}
      />
    </section>
  );
}
