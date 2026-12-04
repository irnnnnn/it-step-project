import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { AppRoute } from '@/src/types/navigation';
import { CartProvider } from '@/src/context/CartContext';
import { PlannerProvider } from '@/src/context/PlannerContext';
import { CookbookProvider } from '@/src/context/CookbookContext';
import { SettingsProvider, useSettings } from '@/src/context/SettingsContext';
import { Header } from '@/src/components/layout/Header';
import { Footer } from '@/src/components/layout/Footer';
import { StorageNotice } from '@/src/components/layout/StorageNotice';
import { HomePage } from '@/src/pages/HomePage';
import { ShoppingListPage } from '@/src/pages/ShoppingListPage';

const CookPlannerPage = lazy(() =>
  import('@/src/pages/CookPlannerPage').then(({ CookPlannerPage }) => ({ default: CookPlannerPage }))
);
const PantryPage = lazy(() =>
  import('@/src/pages/PantryPage').then(({ PantryPage }) => ({ default: PantryPage }))
);
const RecipesPage = lazy(() =>
  import('@/src/pages/RecipesPage').then(({ RecipesPage }) => ({ default: RecipesPage }))
);
const MenuPage = lazy(() =>
  import('@/src/pages/MenuPage').then(({ MenuPage }) => ({ default: MenuPage }))
);
const CookbookPage = lazy(() =>
  import('@/src/pages/CookbookPage').then(({ CookbookPage }) => ({ default: CookbookPage }))
);

function PageLoading() {
  const { t } = useSettings();
  return (
    <p role="status" className="mx-auto max-w-[1200px] px-4 py-10 text-sm text-[#5C695F] dark:text-[#A9B8AC] sm:px-6">
      {t('Завантаження…', 'Loading…')}
    </p>
  );
}

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/cook',
  '/pantry',
  '/recipes',
  '/cookbook',
  '/menu',
  '/shopping-list',
];

function resolveRoute(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (VALID_ROUTES.includes(normalized as AppRoute)) {
    return normalized as AppRoute;
  }
  return '/';
}

export default function App() {
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() =>
    resolveRoute(window.location.pathname)
  );

  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(resolveRoute(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((route: AppRoute) => {
    setCurrentRoute((prev) => {
      if (prev !== route) {
        try {
          window.history.pushState(null, '', route);
        } catch {
          // Ignore pushState restrictions in sandboxed environments
        }
      }
      return route;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const renderMainContent = () => {
    switch (currentRoute) {
      case '/':
        return <HomePage onNavigate={navigate} />;
      case '/cook':
        return <CookPlannerPage onNavigate={navigate} />;
      case '/pantry':
        return <PantryPage onNavigate={navigate} />;
      case '/recipes':
        return <RecipesPage onNavigate={navigate} />;
      case '/cookbook':
        return <CookbookPage onNavigate={navigate} />;
      case '/menu':
        return <MenuPage onNavigate={navigate} />;
      case '/shopping-list':
        return <ShoppingListPage onNavigate={navigate} />;
    }
  };

  return (
    <SettingsProvider>
      <MotionConfig reducedMotion="user">
        <PlannerProvider>
          <CartProvider>
            <CookbookProvider>
              <div className="flex min-h-screen flex-col bg-[#FDFCFA] dark:bg-[#111612] text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200">
                <Header currentRoute={currentRoute} onNavigate={navigate} />
                <StorageNotice />

                <main className="flex-1">
                  <Suspense fallback={<PageLoading />}>{renderMainContent()}</Suspense>
                </main>

                <Footer onNavigate={navigate} />
              </div>
            </CookbookProvider>
          </CartProvider>
        </PlannerProvider>
      </MotionConfig>
    </SettingsProvider>
  );
}
