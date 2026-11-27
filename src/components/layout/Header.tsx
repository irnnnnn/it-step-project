import { useState } from 'react';
import { Menu, UtensilsCrossed } from 'lucide-react';
import { BRAND_NAME, NAV_ITEMS } from '@/src/data/home';
import { useCart } from '@/src/context/CartContext';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/src/components/ui/sheet';
import { cn } from '@/src/lib/utils';

interface HeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function Header({ currentRoute, onNavigate }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { totalItemsCount } = useCart();

  const formatNavLabel = (href: AppRoute, label: string) =>
    href === '/shopping-list' && totalItemsCount > 0
      ? `${label} (${totalItemsCount})`
      : label;

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: AppRoute
  ) => {
    event.preventDefault();
    onNavigate(href);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E3EAE4] bg-[#FDFCFA]">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-lg py-1 font-serif text-xl font-semibold tracking-tight text-[#222B24] transition-colors hover:text-[#568362] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
        >
          <UtensilsCrossed className="h-5 w-5 text-[#568362] shrink-0" aria-hidden="true" />
          <span>{BRAND_NAME}</span>
        </a>

        <nav
          aria-label="Головна навігація"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = currentRoute === item.href;
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative py-1.5 text-[15px] font-medium whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-sm tabular-nums',
                  isActive
                    ? 'text-[#222B24] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#568362]'
                    : 'text-[#5C695F] hover:text-[#222B24]'
                )}
              >
                {formatNavLabel(item.href, item.label)}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Button
            type="button"
            size="default"
            onClick={() => onNavigate('/cook')}
            className="hidden md:inline-flex px-5 shadow-[0_6px_18px_-6px_rgba(86,131,98,0.45)]"
          >
            Що приготувати?
          </Button>

          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Відкрити меню навігації"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#EDF4EE] text-[#222B24] transition-colors hover:bg-[#E0ECE2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] md:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="justify-between">
              <div className="flex flex-col gap-6 pt-2">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <UtensilsCrossed className="h-5 w-5 text-[#568362]" aria-hidden="true" />
                    <span>{BRAND_NAME}</span>
                  </SheetTitle>
                  <SheetDescription>
                    Розділи кулінарного помічника
                  </SheetDescription>
                </SheetHeader>

                <nav aria-label="Мобільна навігація" className="flex flex-col gap-1.5">
                  {NAV_ITEMS.map((item) => {
                    const isActive = currentRoute === item.href;
                    return (
                      <a
                        key={item.href}
                        href={item.href}
                        onClick={(e) => handleLinkClick(e, item.href)}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex min-h-[44px] items-center rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors tabular-nums',
                          isActive
                            ? 'bg-[#EDF4EE] text-[#222B24] font-semibold'
                            : 'text-[#5C695F] hover:bg-[#EDF4EE]/65 hover:text-[#222B24]'
                        )}
                      >
                        {formatNavLabel(item.href, item.label)}
                      </a>
                    );
                  })}
                </nav>
              </div>

              <div className="border-t border-[#E3EAE4] pt-5">
                <Button
                  type="button"
                  size="lg"
                  className="w-full shadow-[0_10px_24px_-8px_rgba(86,131,98,0.45)]"
                  onClick={() => {
                    onNavigate('/cook');
                    setMobileMenuOpen(false);
                  }}
                >
                  Що приготувати?
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
