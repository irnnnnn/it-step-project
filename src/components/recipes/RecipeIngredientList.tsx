import { useSettings } from '@/src/context/SettingsContext';
import { formatIngredientAmount, scaleIngredientAmount } from '@/src/lib/recipePortions';
import { cn } from '@/src/lib/utils';
import type { RecipeIngredient } from '@/src/types/navigation';
import type { ReactNode } from 'react';

export function RecipeIngredientList({ ingredients, baseServings, servings, className, renderAction }: {
  ingredients: readonly RecipeIngredient[];
  baseServings: number;
  servings: number;
  className?: string;
  renderAction?: (index: number) => ReactNode;
}) {
  const { language } = useSettings();
  return (
    <ul className={cn('divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/65 px-5 py-2 text-sm dark:divide-[#2A372D] dark:bg-[#202A22]/85', className)}>
      {ingredients.map((item, index) => (
        <li key={index} className="py-3">
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 text-[#222B24] dark:text-[#F1F5F1]">
              {item.name}
              {item.note && <span className="mt-0.5 block text-[0.85em] text-[#5C695F] dark:text-[#A9B8AC]">{item.note}</span>}
            </span>
            <span className="max-w-[45%] shrink-0 text-right font-medium tabular-nums text-[#568362] dark:text-[#82B38E]">
              {formatIngredientAmount(scaleIngredientAmount(item.amount, baseServings, servings), language)}
            </span>
          </div>
          {renderAction?.(index)}
        </li>
      ))}
    </ul>
  );
}
