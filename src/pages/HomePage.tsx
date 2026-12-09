import { lazy, Suspense, useState } from 'react';
import { useAuth } from '@/src/context/AuthContext';
import { useCart } from '@/src/context/CartContext';
import type { AppRoute, RecipeSummary } from '@/src/types/navigation';
import { HeroSection } from '@/src/components/home/HeroSection';
import { HowItWorksSection } from '@/src/components/home/HowItWorksSection';
import { FeaturedRecipesSection } from '@/src/components/home/FeaturedRecipesSection';
import { WasteBannerSection } from '@/src/components/home/WasteBannerSection';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';

const PersonalHome = lazy(() => import('@/src/components/home/PersonalHome').then(({ PersonalHome }) => ({ default: PersonalHome })));

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const { user } = useAuth();
  const { pantryStock } = useCart();
  const [selected, select] = useState<{ recipe: RecipeSummary; servings?: number } | null>(null);
  const openRecipe = (recipe: RecipeSummary, servings?: number) => select({ recipe, servings });

  return (
    <>
      <HeroSection onNavigate={onNavigate} />
      {(user || Object.keys(pantryStock).length > 0) && <Suspense fallback={null}>
        <PersonalHome signedIn={Boolean(user)} onNavigate={onNavigate} onSelectRecipe={openRecipe} />
      </Suspense>}
      <HowItWorksSection
        onNavigate={onNavigate}
        onSelectRecipe={user ? () => onNavigate('/recipes') : openRecipe}
      />
      {!user && <FeaturedRecipesSection onNavigate={onNavigate} onSelectRecipe={openRecipe} />}
      <WasteBannerSection onNavigate={onNavigate} />

      <RecipeStepsDialog
        recipe={selected?.recipe ?? null}
        open={selected !== null}
        initialServings={selected?.servings}
        onOpenChange={(open) => {
          if (!open) {
            select(null);
          }
        }}
      />
    </>
  );
}
