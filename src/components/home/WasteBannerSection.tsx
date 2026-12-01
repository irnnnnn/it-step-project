import { ArrowRight } from 'lucide-react';
import { WASTE_BANNER_CONTENT } from '@/src/data/home';
import { WASTE_BANNER_EN } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';

interface WasteBannerSectionProps {
  onNavigate: (route: AppRoute) => void;
}

export function WasteBannerSection({ onNavigate }: WasteBannerSectionProps) {
  const { language } = useSettings();
  const content = language === 'uk' ? WASTE_BANNER_CONTENT : WASTE_BANNER_EN;

  return (
    <section
      aria-labelledby="waste-banner-heading"
      className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6 sm:pb-24 lg:px-8"
    >
      <ScrollReveal yOffset={26}>
        <div className="rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] px-6 py-12 sm:px-12 sm:py-16 lg:px-16 transition-colors duration-200">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <div
                aria-hidden="true"
                className="mb-5 h-1 w-12 rounded-full bg-[#7DA988] dark:bg-[#639470]"
              />
              <h2
                id="waste-banner-heading"
                className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                {content.title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#4A584D] dark:text-[#A9B8AC] sm:text-[17px]">
                {content.description}
              </p>
            </div>

            <div className="shrink-0">
              <Button
                type="button"
                size="lg"
                className="group"
                onClick={() => onNavigate('/pantry')}
              >
                <span>{content.ctaLabel}</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
