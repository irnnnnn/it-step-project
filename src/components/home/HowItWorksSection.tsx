import { Search, ShoppingBasket, UtensilsCrossed } from 'lucide-react';
import { motion } from 'motion/react';
import { DEMO_RECIPES, HOW_IT_WORKS_STEPS } from '@/src/data/home';
import { HOW_IT_WORKS_EN } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute, RecipeSummary, HowItWorksStep } from '@/src/types/navigation';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';

interface HowItWorksSectionProps {
  onNavigate: (route: AppRoute) => void;
  onSelectRecipe: (recipe: RecipeSummary) => void;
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
  const { language, t } = useSettings();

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
      className="border-t border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#111612] transition-colors duration-200"
    >
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
        <ScrollReveal className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <h2
            id="fridge-to-plate-heading"
            className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            {t('Від холодильника до тарілки', 'From fridge to plate')}
          </h2>
          <p className="max-w-md text-[15px] leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Проста послідовність, яка допомагає перетворити наявні продукти на смачну страву.',
              'A calm three-step flow that turns ingredients you already have into tonight’s dinner.'
            )}
          </p>
        </ScrollReveal>

        <ol className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8 lg:gap-12">
          {HOW_IT_WORKS_STEPS.map((step, index) => {
            const title =
              language === 'uk'
                ? step.title
                : HOW_IT_WORKS_EN[step.id]?.title ?? step.title;
            const description =
              language === 'uk'
                ? step.description
                : HOW_IT_WORKS_EN[step.id]?.description ?? step.description;

            return (
              <motion.li
                key={step.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15, margin: '0px 0px -30px 0px' }}
                transition={{
                  duration: 0.55,
                  delay: index * 0.1,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group relative border-t border-[#E3EAE4] dark:border-[#2A372D] pt-7 transition-colors duration-200 hover:border-[#568362] dark:hover:border-[#82B38E]"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-serif text-5xl font-medium tracking-tight tabular-nums text-[#7DA988] dark:text-[#74A681] sm:text-6xl">
                    {step.number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepClick(step.id)}
                    aria-label={title}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E] transition-all duration-200 hover:bg-[#568362] dark:hover:bg-[#639470] hover:text-white group-hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] cursor-pointer"
                  >
                    <StepIcon name={step.iconName} />
                  </button>
                </div>

                <h3 className="mt-6 font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {title}
                </h3>

                <p className="mt-2.5 text-[15px] leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                  {description}
                </p>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
