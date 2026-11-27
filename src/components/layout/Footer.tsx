import { UtensilsCrossed } from 'lucide-react';
import {
  BRAND_NAME,
  BRAND_SHORT_DESCRIPTION,
  NAV_ITEMS,
} from '@/src/data/home';
import type { AppRoute } from '@/src/types/navigation';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: AppRoute
  ) => {
    event.preventDefault();
    onNavigate(href);
  };

  return (
    <footer className="border-t border-[#E3EAE4] bg-[#FDFCFA]">
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="max-w-md space-y-3">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="inline-flex items-center gap-2 font-serif text-xl font-semibold text-[#222B24] transition-colors hover:text-[#568362]"
            >
              <UtensilsCrossed className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <span>{BRAND_NAME}</span>
            </a>
            <p className="text-sm leading-relaxed text-[#5C695F]">
              {BRAND_SHORT_DESCRIPTION}
            </p>
          </div>

          <nav
            aria-label="Навігація у нижньому колонтитулі"
            className="flex flex-wrap items-center gap-x-7 gap-y-2.5"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className="text-sm font-medium text-[#5C695F] whitespace-nowrap shrink-0 transition-colors hover:text-[#568362]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="mt-10 border-t border-[#E3EAE4] pt-6 text-xs text-[#768479]">
          © {new Date().getFullYear()} {BRAND_NAME}. Усі права захищено.
        </div>
      </div>
    </footer>
  );
}
