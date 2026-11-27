import { useState } from 'react';
import type { AppRoute, DemoRecipe } from '@/src/types/navigation';
import { HeroSection } from '@/src/components/home/HeroSection';
import { HowItWorksSection } from '@/src/components/home/HowItWorksSection';
import { FeaturedRecipesSection } from '@/src/components/home/FeaturedRecipesSection';
import { WasteBannerSection } from '@/src/components/home/WasteBannerSection';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const [selectedRecipe, setSelectedRecipe] = useState<DemoRecipe | null>(null);

  return (
    <>
      <HeroSection onNavigate={onNavigate} />
      <HowItWorksSection
        onNavigate={onNavigate}
        onSelectRecipe={setSelectedRecipe}
      />
      <FeaturedRecipesSection
        onNavigate={onNavigate}
        onSelectRecipe={setSelectedRecipe}
      />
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
