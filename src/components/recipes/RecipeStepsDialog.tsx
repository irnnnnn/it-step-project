import { lazy, Suspense } from 'react';
import { PageLoadFallback } from '@/src/components/common/PageLoadBoundary';
import type { RecipeStepsDialogProps } from './RecipeStepsContent';

const RecipeStepsContent = lazy(() => import('./RecipeStepsContent')
  .then(({ RecipeStepsContent }) => ({ default: RecipeStepsContent })));

export function RecipeStepsDialog(props: RecipeStepsDialogProps) {
  if (!props.open || !props.recipe) return null;
  return <Suspense fallback={<PageLoadFallback />}>
    <RecipeStepsContent {...props} />
  </Suspense>;
}
