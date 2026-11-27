import { ArrowRight } from 'lucide-react';
import { HERO_CONTENT } from '@/src/data/home';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';

interface HeroSectionProps {
  onNavigate: (route: AppRoute) => void;
}

export function HeroSection({ onNavigate }: HeroSectionProps) {
  return (
    <section className="mx-auto max-w-[1200px] px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-22 lg:px-8 lg:pt-16 lg:pb-24">
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
        <div className="flex flex-col justify-center lg:col-span-5">
          <h1
            className="font-serif font-semibold tracking-tight text-[#222B24]"
            style={{
              fontSize: 'clamp(2.35rem, 4.1vw, 3.6rem)',
              lineHeight: 1.1,
              textWrap: 'balance',
            }}
          >
            {HERO_CONTENT.headlineLead}{' '}
            <span className="text-[#568362]">{HERO_CONTENT.headlineAccent}</span>
          </h1>

          <p className="mt-6 max-w-lg text-base leading-relaxed text-[#5C695F] sm:text-lg">
            {HERO_CONTENT.description}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <Button
              type="button"
              size="xl"
              onClick={() => onNavigate('/cook')}
              className="shadow-[0_14px_30px_-10px_rgba(86,131,98,0.55)] hover:shadow-[0_18px_36px_-10px_rgba(72,114,83,0.65)]"
            >
              <span>{HERO_CONTENT.primaryCta}</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Button>

            <button
              type="button"
              onClick={() => onNavigate('/recipes')}
              className="group inline-flex items-center gap-2 whitespace-nowrap shrink-0 border-b border-[#222B24]/30 pb-1 text-[15px] font-semibold text-[#222B24] transition-colors duration-200 hover:border-[#568362] hover:text-[#568362] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-xs cursor-pointer"
            >
              <span>{HERO_CONTENT.secondaryCta}</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="group">
            <FoodImage
              src={HERO_CONTENT.imageSrc}
              alt={HERO_CONTENT.imageAlt}
              aspectClassName="aspect-[4/3]"
              className="rounded-2xl"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#E3EAE4] pt-3.5 text-sm font-medium text-[#5C695F]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              {HERO_CONTENT.imageNotes.map((note, idx) => (
                <span key={note} className="inline-flex items-center gap-2.5">
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[#7DA988]"
                    />
                  )}
                  <span className="font-serif italic text-[15px] text-[#222B24]">
                    {note}
                  </span>
                </span>
              ))}
            </div>
            <span className="text-xs tracking-wide text-[#768479]">
              Домашня кухня щодня
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
