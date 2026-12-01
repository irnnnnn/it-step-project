import { UtensilsCrossed } from 'lucide-react';
import {
  BRAND_NAME,
  BRAND_SHORT_DESCRIPTION,
  NAV_ITEMS,
} from '@/src/data/home';
import { BRAND_DESC_EN, BRAND_EN, NAV_EN } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';
import type { AppRoute } from '@/src/types/navigation';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { language, t } = useSettings();
  const brandLabel = language === 'uk' ? BRAND_NAME : BRAND_EN;
  const brandDesc =
    language === 'uk' ? BRAND_SHORT_DESCRIPTION : BRAND_DESC_EN;

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: AppRoute
  ) => {
    event.preventDefault();
    onNavigate(href);
  };

  return (
    <footer className="border-t border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#111612] transition-colors duration-200">
      <ScrollReveal yOffset={18} amount="some">
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
            <div className="max-w-md space-y-3">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex items-center gap-2 font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E]"
              >
                <UtensilsCrossed
                  className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                  aria-hidden="true"
                />
                <span>{brandLabel}</span>
              </a>
              <p className="text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                {brandDesc}
              </p>
            </div>

            <nav
              aria-label={t('Навігація у нижньому колонтитулі', 'Footer navigation')}
              className="flex flex-wrap items-center gap-x-7 gap-y-2.5"
            >
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  className="text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] whitespace-nowrap shrink-0 transition-colors hover:text-[#568362] dark:hover:text-[#82B38E]"
                >
                  {language === 'uk' ? item.label : NAV_EN[item.href]}
                </a>
              ))}
            </nav>
          </div>

          <div className="mt-10 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-6 text-xs text-[#768479] dark:text-[#839387]">
            © {new Date().getFullYear()} {brandLabel}.{' '}
            {t('Усі права захищено.', 'All rights reserved.')}
          </div>
        </div>
      </ScrollReveal>
    </footer>
  );
}
