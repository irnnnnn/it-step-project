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
import { SUPERMARKETS } from '@/src/data/supermarkets';
import {
  KITCHEN_APPLIANCES,
  MEAL_OPTIONS,
  WEEK_DAYS,
} from '@/src/data/planner';
import { useCart } from '@/src/context/CartContext';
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

const PLANNER_STEPS: { id: PlannerStepId; title: string }[] = [
  { id: 'supermarket', title: 'Вибір супермаркету' },
  { id: 'diners', title: 'Хто буде їсти' },
  { id: 'schedule', title: 'Прийоми їжі та дні' },
  { id: 'kitchen', title: 'Техніка на кухні' },
  { id: 'diet', title: 'Стиль харчування' },
  { id: 'vibes', title: 'Вподобання страв' },
  { id: 'allergies', title: 'Алергени' },
  { id: 'dislikes', title: 'Нелюблені продукти' },
  { id: 'pantry', title: 'Продукти вдома' },
  { id: 'budget', title: 'Бюджет на тиждень' },
  { id: 'summary', title: 'Рецепти та список покупок' },
];

export function CookPlannerPage({ onNavigate }: CookPlannerPageProps) {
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

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-[#E3EAE4] pb-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C695F] transition-colors hover:text-[#568362] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>На головну</span>
          </button>

          {currentStepIndex > 0 && (
            <button
              type="button"
              onClick={() => goToStep('supermarket')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C695F] transition-colors hover:text-[#568362] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Почати опитування знову</span>
            </button>
          )}
        </div>

        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl">
          Що приготувати?
        </h1>

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="font-medium text-[#222B24] tabular-nums">
              Крок {currentStepIndex + 1} із {PLANNER_STEPS.length}
              <span aria-hidden="true" className="mx-2 text-[#C2D1C5]">
                ·
              </span>
              <span className="text-[#568362]">{currentStepMeta.title}</span>
            </span>
            <span className="font-semibold tabular-nums text-[#568362]">
              {progressPercent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Прогрес проходження опитування"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF4EE]"
          >
            <div
              className="h-full rounded-full bg-[#568362] transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {activeStep === 'supermarket' && (
        <div className="mt-10 space-y-8">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Який супермаркет ви обираєте?
            </h2>
            <p className="mt-2 text-[15px] text-[#5C695F]">
              Оберіть мережу супермаркетів — за її орієнтовними актуальними цінами ми підрахуємо вартість продуктів, яких бракує для рецептів, точно під ваш бюджет.
            </p>

            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {SUPERMARKETS.map((store) => {
                const isSelected = store.id === selectedStoreId;
                return (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => handleSelectStore(store.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'group relative flex flex-col items-center justify-center gap-3 rounded-2xl border px-4 py-6 text-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                      isSelected
                        ? 'border-[#568362] bg-[#EDF4EE] -translate-y-0.5'
                        : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/40'
                    )}
                  >
                    {isSelected && (
                      <span className="absolute right-3 top-3 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#568362] text-white">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}

                    <SupermarketLogo id={store.id} />

                    <div>
                      <div className="text-base font-semibold text-[#222B24]">
                        {store.name}
                      </div>
                      <div className="mt-0.5 text-xs text-[#5C695F]">
                        {store.tagline}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#EDF4EE] p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-center gap-2.5 text-sm text-[#222B24]">
              <Store className="h-4 w-4 text-[#568362]" aria-hidden="true" />
              {selectedStore ? (
                <span>
                  Обраний супермаркет: <strong>{selectedStore.name}</strong> (розрахунок за актуальними цінами мережі)
                </span>
              ) : (
                <span className="text-[#5C695F]">
                  Оберіть один із супермаркетів вище, щоб перейти далі.
                </span>
              )}
            </div>

            <Button
              type="button"
              size="lg"
              disabled={!selectedStore}
              onClick={() => goToStep('diners')}
            >
              <span>Далі: Хто буде їсти?</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {activeStep === 'diners' && (
        <div className="mt-10 space-y-10">
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Хто буде їсти?
            </h2>
            <p className="mt-2 text-[15px] text-[#5C695F]">
              Вкажіть кількість дорослих і дітей, щоб розрахувати потрібний розмір порцій.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EDF4EE] text-[#568362]">
                  <User className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-[#222B24]">
                    Дорослі
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#5C695F]">
                    Повноцінні домашні порції для дорослих членів родини чи гостей.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#E3EAE4] pt-5">
                <span className="text-sm font-medium text-[#5C695F]">
                  Кількість осіб
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Зменшити кількість дорослих"
                    onClick={() => updateDiners('adults', -1)}
                    disabled={diners.adults <= 0}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#EDF4EE] text-[#222B24] transition-colors hover:bg-[#E0ECE2] disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="w-10 text-center font-serif text-2xl font-semibold tabular-nums text-[#222B24]">
                    {diners.adults}
                  </span>
                  <button
                    type="button"
                    aria-label="Збільшити кількість дорослих"
                    onClick={() => updateDiners('adults', 1)}
                    disabled={diners.adults >= 12}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#EDF4EE] text-[#222B24] transition-colors hover:bg-[#E0ECE2] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EDF4EE] text-[#568362]">
                  <Baby className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-[#222B24]">
                    Діти
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#5C695F]">
                    Менші порції та ніжні, збалансовані домашні поєднання для дітей.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#E3EAE4] pt-5">
                <span className="text-sm font-medium text-[#5C695F]">
                  Кількість дітей
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Зменшити кількість дітей"
                    onClick={() => updateDiners('children', -1)}
                    disabled={diners.children <= 0}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#EDF4EE] text-[#222B24] transition-colors hover:bg-[#E0ECE2] disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="w-10 text-center font-serif text-2xl font-semibold tabular-nums text-[#222B24]">
                    {diners.children}
                  </span>
                  <button
                    type="button"
                    aria-label="Збільшити кількість дітей"
                    onClick={() => updateDiners('children', 1)}
                    disabled={diners.children >= 12}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#EDF4EE] text-[#222B24] transition-colors hover:bg-[#E0ECE2] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <div className="text-sm text-[#222B24] tabular-nums">
                Разом за столом: <strong>{diners.adults}</strong> дорослих і{' '}
                <strong>{diners.children}</strong> дітей ({effectivePortions} порцій)
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                className="bg-[#FDFCFA] hover:bg-[#FDFCFA]/80"
                onClick={() => goToStep('supermarket')}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Назад</span>
              </Button>

              <Button
                type="button"
                size="lg"
                disabled={totalPeople === 0}
                onClick={() => goToStep('schedule')}
              >
                <span>Далі: Прийоми їжі</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {activeStep === 'schedule' && (
        <div className="mt-10 space-y-12">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Які прийоми їжі?
            </h2>
            <p className="mt-2 text-[15px] text-[#5C695F]">
              Можна обрати один або кілька варіантів, на які ви хочете підібрати рецепти.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {MEAL_OPTIONS.map((meal) => {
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
                      'relative flex flex-col items-start gap-3 rounded-2xl border p-5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                      isSelected
                        ? 'border-[#568362] bg-[#EDF4EE] -translate-y-0.5'
                        : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/40'
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={cn(
                          'inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors',
                          isSelected
                            ? 'bg-[#568362] text-white'
                            : 'bg-[#EDF4EE] text-[#568362]'
                        )}
                      >
                        <MealIcon id={meal.id} />
                      </span>

                      {isSelected && (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#568362] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="font-serif text-xl font-semibold text-[#222B24]">
                        {meal.label}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-[#5C695F]">
                        {meal.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[#E3EAE4] pt-10">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
                  По яких днях плануєш готувати?
                </h2>
                <p className="mt-2 text-[15px] text-[#5C695F]">
                  Оберіть потрібні дні тижня (можна вибрати кілька варіантів).
                </p>
              </div>

              <div className="flex items-center gap-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => setSelectedDays(WEEK_DAYS.map((day) => day.id))}
                  className="text-[#568362] hover:text-[#487253] cursor-pointer"
                >
                  Обрати всі
                </button>
                <span aria-hidden="true" className="text-[#C2D1C5]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDays([])}
                  className="text-[#5C695F] hover:text-[#222B24] cursor-pointer"
                >
                  Очистити
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {WEEK_DAYS.map((day) => {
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
                      'relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-3 py-4 text-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                      isSelected
                        ? 'border-[#568362] bg-[#EDF4EE] text-[#222B24]'
                        : 'border-[#E3EAE4] bg-[#FDFCFA] text-[#5C695F] hover:border-[#7DA988] hover:text-[#222B24]'
                    )}
                  >
                    <span
                      className={cn(
                        'font-serif text-lg font-semibold',
                        isSelected ? 'text-[#568362]' : 'text-[#222B24]'
                      )}
                    >
                      {day.shortLabel}
                    </span>
                    <span className="text-xs font-medium">{day.fullLabel}</span>
                    {isSelected && (
                      <span className="mt-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#568362] text-white">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-center gap-3 text-sm text-[#222B24] tabular-nums">
              <CalendarDays className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <span>
                Обрано прийомів їжі: <strong>{selectedMeals.length}</strong> · Днів тижня:{' '}
                <strong>{selectedDays.length}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                className="bg-[#FDFCFA] hover:bg-[#FDFCFA]/80"
                onClick={() => goToStep('diners')}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Назад</span>
              </Button>

              <Button
                type="button"
                size="lg"
                disabled={selectedMeals.length === 0 || selectedDays.length === 0}
                onClick={() => goToStep('kitchen')}
              >
                <span>Далі: Що є на кухні?</span>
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
              <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
                Що є на кухні?
              </h2>
              <p className="mt-2 text-[15px] text-[#5C695F]">
                Натискайте на побутову техніку, яка є у вас вдома, щоб ми підбирали зручні рецепти.
              </p>
            </div>

            <div className="flex items-center gap-4 text-sm font-medium shrink-0">
              <button
                type="button"
                onClick={() =>
                  setSelectedAppliances(KITCHEN_APPLIANCES.map((a) => a.id))
                }
                className="text-[#568362] hover:text-[#487253] cursor-pointer"
              >
                Обрати все
              </button>
              <span aria-hidden="true" className="text-[#C2D1C5]">
                ·
              </span>
              <button
                type="button"
                onClick={() => setSelectedAppliances([])}
                className="text-[#5C695F] hover:text-[#222B24] cursor-pointer"
              >
                Очистити
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {KITCHEN_APPLIANCES.map((appliance) => {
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
                    'group relative flex flex-col overflow-hidden rounded-3xl border text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                    isSelected
                      ? 'border-[#568362] bg-[#EDF4EE]/75 -translate-y-0.5'
                      : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988]'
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
                          ? 'border-[#568362] bg-[#568362] text-white'
                          : 'border-[#E3EAE4] bg-[#FDFCFA]/95 text-[#5C695F]'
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
                      <h3 className="font-serif text-xl font-semibold text-[#222B24]">
                        {appliance.name}
                      </h3>
                      <span
                        className={cn(
                          'text-xs font-semibold',
                          isSelected ? 'text-[#568362]' : 'text-[#768479]'
                        )}
                      >
                        {isSelected ? 'Є на кухні' : 'Додати'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F]">
                      {appliance.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col justify-between gap-5 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-center gap-3 text-sm text-[#222B24] tabular-nums">
              <CookingPot className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <span>
                Обрано техніки: <strong>{selectedAppliances.length}</strong> із{' '}
                {KITCHEN_APPLIANCES.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                className="bg-[#FDFCFA] hover:bg-[#FDFCFA]/80"
                onClick={() => goToStep('schedule')}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Назад</span>
              </Button>

              <Button
                type="button"
                size="lg"
                onClick={() => goToStep('diet')}
              >
                <span>Далі: Стиль харчування</span>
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
