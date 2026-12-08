import { lazy, Suspense, useState } from 'react';
import { useAuth } from '@/src/context/AuthContext';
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
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSummary | null>(null);

  return (
    <>
      <HeroSection onNavigate={onNavigate} />
      {user && <Suspense fallback={null}><PersonalHome onNavigate={onNavigate} onSelectRecipe={setSelectedRecipe} /></Suspense>}
      <HowItWorksSection
        onNavigate={onNavigate}
        onSelectRecipe={user ? () => onNavigate('/recipes') : setSelectedRecipe}
      />
      {!user && <FeaturedRecipesSection onNavigate={onNavigate} onSelectRecipe={setSelectedRecipe} />}
      <WasteBannerSection onNavigate={onNavigate} />

      <RecipeStepsDialog
        recipe={selectedRecipe}
        open={selectedRecipe !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedRecipe(null);
          }
        }}
      />
    </>
  );
}
