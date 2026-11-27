import { useEffect, useState } from 'react';
import { Check, Clock, Flame, Users } from 'lucide-react';
import type { DemoRecipe } from '@/src/types/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { cn } from '@/src/lib/utils';

interface RecipeStepsDialogProps {
  recipe: DemoRecipe | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RecipeStepsDialog({
  recipe,
  open,
  onOpenChange,
}: RecipeStepsDialogProps) {
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);

  useEffect(() => {
    setCompletedSteps([]);
  }, [recipe?.id]);

  if (!recipe) {
    return null;
  }

  const toggleStep = (stepNumber: string) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNumber)
        ? prev.filter((item) => item !== stepNumber)
        : [...prev, stepNumber]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="overflow-y-auto">
          <div className="grid grid-cols-1 gap-6 border-b border-[#E3EAE4] p-6 sm:grid-cols-12 sm:p-8">
            <div className="sm:col-span-5">
              <FoodImage
                src={recipe.imageSrc}
                alt={recipe.imageAlt}
                aspectClassName="aspect-[4/3]"
              />
            </div>

            <div className="flex flex-col justify-center sm:col-span-7 sm:pr-8">
              <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
                {recipe.category}
              </div>

              <DialogTitle className="mt-2">{recipe.title}</DialogTitle>

              <DialogDescription className="mt-3 text-[15px]">
                {recipe.shortDescription}
              </DialogDescription>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-medium text-[#5C695F] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                  <span>{recipe.cookingTimeMinutes} хв</span>
                </span>
                <span aria-hidden="true" className="text-[#C2D1C5]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                  <span>{recipe.servingsLabel}</span>
                </span>
                <span aria-hidden="true" className="text-[#C2D1C5]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                  <span>{recipe.nutrition.kcal} ккал / порція</span>
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-4 gap-2 border-t border-[#E3EAE4] pt-3.5 text-center tabular-nums">
                <div>
                  <dt className="text-[11px] font-medium text-[#5C695F]">Калорії</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#222B24]">
                    {recipe.nutrition.kcal} ккал
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[#5C695F]">Білки</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#222B24]">
                    {recipe.nutrition.proteinG} г
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[#5C695F]">Жири</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#222B24]">
                    {recipe.nutrition.fatG} г
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[#5C695F]">Вуглеводи</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[#222B24]">
                    {recipe.nutrition.carbsG} г
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h3 className="font-serif text-xl font-semibold text-[#222B24]">
                Інгредієнти
              </h3>
              <ul className="mt-4 divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/65 px-5 py-2">
                {recipe.ingredients.map((item) => (
                  <li
                    key={item.name}
                    className="flex items-baseline justify-between gap-4 py-3 text-sm"
                  >
                    <span className="text-[#222B24]">{item.name}</span>
                    <span className="shrink-0 font-medium tabular-nums text-[#568362]">
                      {item.amount}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-7">
              <h3 className="font-serif text-xl font-semibold text-[#222B24]">
                Покрокове приготування
              </h3>
              <ol className="mt-4 space-y-4">
                {recipe.steps.map((step) => {
                  const isDone = completedSteps.includes(step.stepNumber);
                  return (
                    <li
                      key={step.stepNumber}
                      className={cn(
                        'rounded-2xl border border-[#E3EAE4] p-4 transition-colors duration-200',
                        isDone ? 'bg-[#EDF4EE]/55' : 'bg-[#FDFCFA]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStep(step.stepNumber)}
                        aria-pressed={isDone}
                        className="flex w-full items-start gap-3.5 rounded-xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors',
                            isDone
                              ? 'border-[#568362] bg-[#568362] text-white'
                              : 'border-[#C2D1C5] bg-[#EDF4EE] text-[#568362]'
                          )}
                        >
                          {isDone ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            step.stepNumber
                          )}
                        </span>

                        <div className="flex-1">
                          <div
                            className={cn(
                              'font-serif text-base font-semibold transition-colors',
                              isDone
                                ? 'text-[#5C695F] line-through'
                                : 'text-[#222B24]'
                            )}
                          >
                            {step.title}
                          </div>
                          <p
                            className={cn(
                              'mt-1 text-sm leading-relaxed transition-colors',
                              isDone ? 'text-[#768479]' : 'text-[#5C695F]'
                            )}
                          >
                            {step.instruction}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#E3EAE4] bg-[#FDFCFA] px-6 py-4 sm:px-8">
          <span className="text-xs text-[#5C695F] tabular-nums">
            Виконано кроків: {completedSteps.length} із {recipe.steps.length}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Закрити
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
