import { ChefHat } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Intent } from '@/src/lib/assistant/contract';

export function AssistantLink({ intent, recipeId, children }: { intent: Intent; recipeId?: string; children: ReactNode }) {
  const query = new URLSearchParams({ intent, ...(recipeId && { recipe: recipeId }) });
  return <a href={'/assistant?' + query.toString()} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary">
    <ChefHat className="size-4 shrink-0" aria-hidden="true" />{children}</a>;
}
