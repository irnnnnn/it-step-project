import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { HERO_CONTENT } from '@/src/data/home';
import { HERO_EN } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';

interface HeroSectionProps {
  onNavigate: (route: AppRoute) => void;
}

export function HeroSection({ onNavigate }: HeroSectionProps) {
  const { language, t } = useSettings();
  const content =
    language === 'uk'
      ? { ...HERO_CONTENT, caption: 'Домашня кухня щодня' }
      : {
          ...HERO_CONTENT,
          ...HERO_EN,
        };

  return (
    <section className="mx-auto max-w-[1200px] px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-22 lg:px-8 lg:pt-16 lg:pb-24">
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col justify-center lg:col-span-5"
        >
          <h1
            className="font-serif font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1]"
            style={{
              fontSize: 'clamp(2.35rem, 4.1vw, 3.6rem)',
              lineHeight: 1.1,
              textWrap: 'balance',
            }}
          >
            {content.headlineLead}{' '}
            <span className="text-[#568362] dark:text-[#82B38E]">
              {content.headlineAccent}
            </span>
          </h1>

          <p className="mt-6 max-w-lg text-base leading-relaxed text-[#5C695F] dark:text-[#A9B8AC] sm:text-lg">
            {content.description}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <motion.div
              whileHover={{ scale: 1.025, y: -2 }}
              whileTap={{ scale: 0.975 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            >
              <Button
                type="button"
                size="xl"
                onClick={() => onNavigate('/cook')}
                className="cta-hero-btn group"
              >
                <span>{content.primaryCta}</span>
                <ArrowRight
                  className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Button>
            </motion.div>

            <button
              type="button"
              onClick={() => onNavigate('/recipes')}
              className="group inline-flex items-center gap-2 whitespace-nowrap shrink-0 border-b border-[#222B24]/30 dark:border-[#F1F5F1]/30 pb-1 text-[15px] font-semibold text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200 hover:border-[#568362] dark:hover:border-[#82B38E] hover:text-[#568362] dark:hover:text-[#82B38E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-xs cursor-pointer"
            >
              <span>{content.secondaryCta}</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7"
        >
          <div className="group">
            <FoodImage
              loading="eager"
              fetchPriority="high"
              src={content.imageSrc}
              srcSet="/assets/home/hero-dish-640.webp 640w, /assets/home/hero-dish-1024.webp 1024w, /assets/home/hero-dish-1200.webp 1200w"
              sizes="(min-width: 1200px) 640px, (min-width: 1024px) 55vw, calc(100vw - 32px)"
              alt={content.imageAlt}
              aspectClassName="aspect-[4/3]"
              className="rounded-2xl"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3.5 text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              {content.imageNotes.map((note, idx) => (
                <span key={note} className="inline-flex items-center gap-2.5">
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[#7DA988] dark:bg-[#82B38E]"
                    />
                  )}
                  <span className="font-serif italic text-[15px] text-[#222B24] dark:text-[#F1F5F1]">
                    {note}
                  </span>
                </span>
              ))}
            </div>
            <span className="text-xs tracking-wide text-[#768479] dark:text-[#839387]">
              {t('Домашня кухня щодня', content.caption)}
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
