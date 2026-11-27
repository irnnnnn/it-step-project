import { Search, ShoppingBasket, UtensilsCrossed } from 'lucide-react';
import { DEMO_RECIPES, HOW_IT_WORKS_STEPS } from '@/src/data/home';
import type { AppRoute, DemoRecipe, HowItWorksStep } from '@/src/types/navigation';

interface HowItWorksSectionProps {
  onNavigate: (route: AppRoute) => void;
  onSelectRecipe: (recipe: DemoRecipe) => void;
}

function StepIcon({ name }: { name: HowItWorksStep['iconName'] }) {
  switch (name) {
    case 'basket':
      return <ShoppingBasket className="h-5 w-5" aria-hidden="true" />;
    case 'search':
      return <Search className="h-5 w-5" aria-hidden="true" />;
    case 'utensils':
      return <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />;
  }
}

export function HowItWorksSection({
  onNavigate,
  onSelectRecipe,
}: HowItWorksSectionProps) {
  const handleStepClick = (stepId: string) => {
    if (stepId === 'add-products') {
      onNavigate('/pantry');
      return;
    }
    if (stepId === 'choose-recipe') {
      const target = document.getElementById('inspiration');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      } else {
        onNavigate('/recipes');
      }
      return;
    }
    onSelectRecipe(DEMO_RECIPES[0]);
  };

  return (
    <section
      aria-labelledby="fridge-to-plate-heading"
      className="border-t border-[#E3EAE4] bg-[#FDFCFA]"
    >
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <h2
            id="fridge-to-plate-heading"
            className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Від холодильника до тарілки
          </h2>
          <p className="max-w-md text-[15px] leading-relaxed text-[#5C695F]">
            Проста послідовність, яка допомагає перетворити наявні продукти на смачну страву.
          </p>
        </div>

        <ol className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8 lg:gap-12">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <li
              key={step.id}
              className="group relative border-t border-[#E3EAE4] pt-7 transition-colors duration-200 hover:border-[#568362]"
            >
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-serif text-5xl font-medium tracking-tight tabular-nums text-[#7DA988] sm:text-6xl">
                  {step.number}
                </span>
                <button
                  type="button"
                  onClick={() => handleStepClick(step.id)}
                  aria-label={step.title}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EDF4EE] text-[#568362] transition-all duration-200 hover:bg-[#568362] hover:text-white group-hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] cursor-pointer"
                >
                  <StepIcon name={step.iconName} />
                </button>
              </div>

              <h3 className="mt-6 font-serif text-2xl font-semibold text-[#222B24]">
                {step.title}
              </h3>

              <p className="mt-2.5 text-[15px] leading-relaxed text-[#5C695F]">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
