import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useSettings } from '@/src/context/SettingsContext';
import { loadRecipeDetails } from '@/src/data/loadRecipeDetails';
import type { DemoRecipe, RecipeSummary } from '@/src/types/navigation';
import type { RecipeStepsDialogProps } from './RecipeStepsContent';

type DialogProps = Omit<RecipeStepsDialogProps, 'recipe'> & { recipe: RecipeSummary | null };
type LoadedContent = typeof import('./RecipeStepsContent')['RecipeStepsContent'];
type RecipeLoad = { source: RecipeSummary; loaded: { details: DemoRecipe; Content: LoadedContent } | null };

function LoadRecipe({ recipe, ...props }: DialogProps & { recipe: RecipeSummary }) {
  const { language, t } = useSettings();
  const [result, setResult] = useState<RecipeLoad>();

  useEffect(() => {
    let active = true;
    void Promise.all([loadRecipeDetails(recipe), import('./RecipeStepsContent')]).then(([details, { RecipeStepsContent: Content }]) => {
      if (active) setResult({ source: recipe, loaded: { details, Content } });
    }, () => {
      if (active) setResult({ source: recipe, loaded: null });
    });
    return () => { active = false; };
  }, [recipe]);

  if (result?.source === recipe && result.loaded) {
    const { Content, details } = result.loaded;
    return <Content {...props} recipe={details} />;
  }

  const failed = result?.source === recipe;
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent className="max-w-md gap-3 p-6 pr-12" onCloseAutoFocus={(event) => event.preventDefault()}>
      <DialogTitle className="font-serif text-xl">{language === 'uk' ? recipe.title : recipe.english.title}</DialogTitle>
      <DialogDescription role={failed ? 'alert' : 'status'}>
        {failed ? t('Не вдалося завантажити інструкцію. Спробуйте відкрити рецепт ще раз або оновіть сторінку.',
          'The instructions could not load. Reopen the recipe or reload the page.')
          : t('Завантажуємо інструкцію…', 'Loading instructions…')}
      </DialogDescription>
    </DialogContent>
  </Dialog>;
}

export function RecipeStepsDialog(props: DialogProps) {
  if (!props.open || !props.recipe) return null;
  return <LoadRecipe {...props} recipe={props.recipe} />;
}
