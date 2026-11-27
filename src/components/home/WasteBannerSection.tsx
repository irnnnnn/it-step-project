import { ArrowRight } from 'lucide-react';
import { WASTE_BANNER_CONTENT } from '@/src/data/home';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';

interface WasteBannerSectionProps {
  onNavigate: (route: AppRoute) => void;
}

export function WasteBannerSection({ onNavigate }: WasteBannerSectionProps) {
  return (
    <section
      aria-labelledby="waste-banner-heading"
      className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6 sm:pb-24 lg:px-8"
    >
      <div className="rounded-3xl bg-[#EDF4EE] px-6 py-12 sm:px-12 sm:py-16 lg:px-16">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <div
              aria-hidden="true"
              className="mb-5 h-1 w-12 rounded-full bg-[#7DA988]"
            />
            <h2
              id="waste-banner-heading"
              className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              {WASTE_BANNER_CONTENT.title}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#4A584D] sm:text-[17px]">
              {WASTE_BANNER_CONTENT.description}
            </p>
          </div>

          <div className="shrink-0">
            <Button
              type="button"
              size="lg"
              onClick={() => onNavigate('/pantry')}
            >
              <span>{WASTE_BANNER_CONTENT.ctaLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
