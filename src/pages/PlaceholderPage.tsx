import { ArrowLeft, BookOpen, ListChecks, ShoppingBasket } from 'lucide-react';
import { PLACEHOLDER_PAGES } from '@/src/data/home';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card';

interface PlaceholderPageProps {
  route: Exclude<AppRoute, '/' | '/cook'>;
  onNavigate: (route: AppRoute) => void;
}

function SectionIcon({ route }: { route: Exclude<AppRoute, '/' | '/cook'> }) {
  switch (route) {
    case '/pantry':
      return <ShoppingBasket className="h-6 w-6" aria-hidden="true" />;
    case '/recipes':
      return <BookOpen className="h-6 w-6" aria-hidden="true" />;
    case '/shopping-list':
      return <ListChecks className="h-6 w-6" aria-hidden="true" />;
  }
}

export function PlaceholderPage({ route, onNavigate }: PlaceholderPageProps) {
  const page = PLACEHOLDER_PAGES[route];

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <Card className="border-[#E3EAE4] bg-[#FDFCFA]">
          <CardHeader className="p-8 pb-4 sm:p-10 sm:pb-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF4EE] text-[#568362]">
              <SectionIcon route={route} />
            </div>

            <CardTitle className="pt-5 font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl">
              {page.title}
            </CardTitle>

            <p className="pt-2 text-base leading-relaxed text-[#5C695F]">
              {page.subtitle}
            </p>
          </CardHeader>

          <CardContent className="p-8 pt-2 sm:p-10 sm:pt-3">
            <div className="rounded-2xl bg-[#EDF4EE]/80 p-6">
              <h2 className="text-sm font-semibold text-[#222B24]">
                Що буде доступно в цьому розділі:
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#4A584D]">
                {page.plannedFeatures.map((feature, index) => (
                  <li key={feature} className="flex items-start gap-3">
                    <span className="mt-0.5 font-serif text-xs font-semibold tabular-nums text-[#568362]">
                      0{index + 1}
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Button type="button" onClick={() => onNavigate('/')}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>На головну</span>
              </Button>

              {route !== '/recipes' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onNavigate('/recipes')}
                >
                  Перейти до рецептів
                </Button>
              )}

              {route === '/recipes' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onNavigate('/pantry')}
                >
                  Мої продукти
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
