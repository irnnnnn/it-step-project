import { useEffect, useState } from 'react';
import { BookMarked, ChefHat, Menu, MessageCircle, Moon, Sun, UtensilsCrossed } from 'lucide-react';
import { BRAND_NAME, NAV_ITEMS } from '@/src/data/home';
import { BRAND_EN, NAV_EN } from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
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
import { AccountControl } from './AccountControl';

interface HeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function Header({ currentRoute, onNavigate }: HeaderProps) {
  const [openMenu, setOpenMenu] = useState<'profile' | 'navigation' | null>(null);
  useEffect(() => { setOpenMenu(null); }, [currentRoute]);
  const { totalItemsCount } = useCart();
  const { language, setLanguage, theme, toggleTheme, t } = useSettings();

  const brandLabel = language === 'uk' ? BRAND_NAME : BRAND_EN;

  const formatNavLabel = (href: AppRoute, ukLabel: string) => {
    const label = language === 'uk' ? ukLabel : NAV_EN[href];
    return href === '/shopping-list' && totalItemsCount > 0
      ? `${label} (${totalItemsCount})`
      : label;
  };

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: AppRoute
  ) => {
    event.preventDefault();
    onNavigate(href);
    setOpenMenu(null);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA]/95 dark:bg-[#111612]/95 backdrop-blur-sm transition-colors duration-200">
      <div className="mx-auto flex h-17 max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-6 xl:gap-5 xl:px-8">
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-lg py-1 font-serif text-xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
        >
          <UtensilsCrossed
            className="h-5 w-5 text-[#568362] dark:text-[#82B38E] shrink-0"
            aria-hidden="true"
          />
          <span>{brandLabel}</span>
        </a>

        <nav
          aria-label={t('Головна навігація', 'Main navigation')}
          className="hidden items-center gap-3 lg:flex xl:gap-5"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = currentRoute === item.href;
            return (
              <a
                key={item.href}
                href={item.href}
                title={item.href === '/cookbook' || item.href === '/assistant' ? formatNavLabel(item.href, item.label) : undefined}
                onClick={(e) => handleLinkClick(e, item.href)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-sm tabular-nums xl:text-[15px]',
                  isActive
                    ? 'text-[#222B24] dark:text-[#F1F5F1] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#568362] dark:after:bg-[#74A681]'
                    : 'text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
                )}
              >
                {item.href === '/cookbook' ? (
                  <>
                    <BookMarked className="size-5 xl:hidden" aria-hidden="true" />
                    <span className="sr-only xl:not-sr-only">{formatNavLabel(item.href, item.label)}</span>
                  </>
                ) : item.href === '/assistant' ? <>
                  <MessageCircle className="size-5" aria-hidden="true" />
                  <span className="sr-only">{formatNavLabel(item.href, item.label)}</span>
                </> : formatNavLabel(item.href, item.label)}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* Language switch (UA / EN) */}
          <div
            role="group"
            aria-label={t('Вибір мови', 'Language selector')}
            className="hidden sm:inline-flex items-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/70 dark:bg-[#202A22] p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              onClick={() => setLanguage('uk')}
              aria-pressed={language === 'uk'}
              className={cn(
                'rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer',
                language === 'uk'
                  ? 'bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1] shadow-xs'
                  : 'text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
              )}
            >
              UA
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              aria-pressed={language === 'en'}
              className={cn(
                'rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer',
                language === 'en'
                  ? 'bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1] shadow-xs'
                  : 'text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
              )}
            >
              EN
            </button>
          </div>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark'
                ? t('Увімкнути світлу тему', 'Switch to light theme')
                : t('Увімкнути темну тему', 'Switch to dark theme')
            }
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/70 dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-all duration-200 hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#82B38E]" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-[#568362]" aria-hidden="true" />
            )}
          </button>

          <Button
            type="button"
            size="lg"
            onClick={() => onNavigate('/cook')}
            className="cta-header-btn hidden md:inline-flex px-4 lg:px-3 xl:px-4 shadow-[0_8px_22px_-8px_rgba(86,131,98,0.52)] hover:shadow-[0_12px_28px_-8px_rgba(86,131,98,0.65)]"
          >
            <ChefHat aria-hidden="true" className="hidden size-5 lg:block xl:hidden" />
            <span className="lg:sr-only xl:not-sr-only">{t('Що приготувати?', 'What to cook?')}</span>
          </Button>

          <AccountControl currentRoute={currentRoute} onNavigate={onNavigate} open={openMenu === 'profile'}
            setOpen={(open) => setOpenMenu((current) => open ? 'profile' : current === 'profile' ? null : current)} />

          <Sheet open={openMenu === 'navigation'} onOpenChange={(open) =>
            setOpenMenu((current) => open ? 'navigation' : current === 'navigation' ? null : current)}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label={t('Відкрити меню навігації', 'Open navigation menu')}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] transition-colors hover:bg-[#E0ECE2] dark:hover:bg-[#29362C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] lg:hidden cursor-pointer"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="justify-between">
              <div className="flex flex-col gap-6 pt-2">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <UtensilsCrossed
                      className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                      aria-hidden="true"
                    />
                    <span>{brandLabel}</span>
                  </SheetTitle>
                  <SheetDescription>
                    {t('Розділи кулінарного помічника', 'Culinary companion sections')}
                  </SheetDescription>
                </SheetHeader>

                <nav
                  aria-label={t('Мобільна навігація', 'Mobile navigation')}
                  className="flex flex-col gap-1.5"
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
                          'flex min-h-[44px] items-center rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors tabular-nums',
                          isActive
                            ? 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] font-semibold'
                            : 'text-[#5C695F] dark:text-[#A9B8AC] hover:bg-[#EDF4EE]/65 dark:hover:bg-[#202A22]/70 hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
                        )}
                      >
                        {formatNavLabel(item.href, item.label)}
                      </a>
                    );
                  })}
                </nav>

                <div className="flex items-center justify-between gap-3 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-4">
                  <span className="text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC]">
                    {t('Мова', 'Language')}
                  </span>
                  <div className="inline-flex items-center rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/70 dark:bg-[#202A22] p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setLanguage('uk')}
                      aria-pressed={language === 'uk'}
                      className={cn(
                        'rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer',
                        language === 'uk'
                          ? 'bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1]'
                          : 'text-[#5C695F] dark:text-[#A9B8AC]'
                      )}
                    >
                      UA
                    </button>
                    <button
                      type="button"
                      onClick={() => setLanguage('en')}
                      aria-pressed={language === 'en'}
                      className={cn(
                        'rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer',
                        language === 'en'
                          ? 'bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1]'
                          : 'text-[#5C695F] dark:text-[#A9B8AC]'
                      )}
                    >
                      EN
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#E3EAE4] dark:border-[#2A372D] pt-5">
                <Button
                  type="button"
                  size="lg"
                  className="cta-header-btn w-full shadow-[0_10px_24px_-8px_rgba(86,131,98,0.45)]"
                  onClick={() => {
                    onNavigate('/cook');
                    setOpenMenu(null);
                  }}
                >
                  {t('Що приготувати?', 'What to cook?')}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
