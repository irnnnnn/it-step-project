import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { AppRoute } from '@/src/types/navigation';
import { CartProvider } from '@/src/context/CartContext';
import { SettingsProvider } from '@/src/context/SettingsContext';
import { Header } from '@/src/components/layout/Header';
import { Footer } from '@/src/components/layout/Footer';
import { HomePage } from '@/src/pages/HomePage';
import { CookPlannerPage } from '@/src/pages/CookPlannerPage';
import { PantryPage } from '@/src/pages/PantryPage';
import { RecipesPage } from '@/src/pages/RecipesPage';
import { ShoppingListPage } from '@/src/pages/ShoppingListPage';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/cook',
  '/pantry',
  '/recipes',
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
      case '/shopping-list':
        return <ShoppingListPage onNavigate={navigate} />;
    }
  };

  return (
    <SettingsProvider>
      <MotionConfig reducedMotion="user">
        <CartProvider>
          <div className="flex min-h-screen flex-col bg-[#FDFCFA] dark:bg-[#111612] text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200">
            <Header currentRoute={currentRoute} onNavigate={navigate} />

            <main className="flex-1">{renderMainContent()}</main>

            <Footer onNavigate={navigate} />
          </div>
        </CartProvider>
      </MotionConfig>
    </SettingsProvider>
  );
}
