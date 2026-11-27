import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '@/src/types/navigation';
import { Header } from '@/src/components/layout/Header';
import { Footer } from '@/src/components/layout/Footer';
import { HomePage } from '@/src/pages/HomePage';
import { CookPlannerPage } from '@/src/pages/CookPlannerPage';
import { PlaceholderPage } from '@/src/pages/PlaceholderPage';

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
    if (currentRoute === '/') {
      return <HomePage onNavigate={navigate} />;
    }
    if (currentRoute === '/cook') {
      return <CookPlannerPage onNavigate={navigate} />;
    }
    return <PlaceholderPage route={currentRoute} onNavigate={navigate} />;
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FDFCFA] text-[#222B24]">
      <Header currentRoute={currentRoute} onNavigate={navigate} />

      <main className="flex-1">{renderMainContent()}</main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
