import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { AppRoute } from '@/src/types/navigation';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { GuestImportNotice, SyncAttentionNotice } from '@/src/components/account/SyncStatus';
import { PersonalizationProvider } from '@/src/context/PersonalizationContext';
import { UserDataScope } from '@/src/context/UserDataScope';
import { CartProvider } from '@/src/context/CartContext';
import { PlannerProvider } from '@/src/context/PlannerContext';
import { CookbookProvider } from '@/src/context/CookbookContext';
import { SettingsProvider, useSettings } from '@/src/context/SettingsContext';
import { Header } from '@/src/components/layout/Header';
import { Footer } from '@/src/components/layout/Footer';
import { StorageNotice } from '@/src/components/layout/StorageNotice';
import { HomePage } from '@/src/pages/HomePage';
import { PageLoadBoundary, PageLoadFallback } from '@/src/components/common/PageLoadBoundary';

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

const AccountPage = lazy(() =>
  import('@/src/pages/AccountPage').then(({ AccountPage }) => ({ default: AccountPage }))
);

const ShoppingListPage = lazy(() =>
  import('@/src/pages/ShoppingListPage').then(({ ShoppingListPage }) => ({ default: ShoppingListPage }))
);
const AssistantPage = lazy(() =>
  import('@/src/pages/AssistantPage').then(({ AssistantPage }) => ({ default: AssistantPage }))
);

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/cook',
  '/pantry',
  '/recipes',
  '/cookbook',
  '/menu',
  '/shopping-list',
  '/account',
  '/assistant',
];

function resolveRoute(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (VALID_ROUTES.includes(normalized as AppRoute)) {
    return normalized as AppRoute;
  }
  return '/';
}

function AppContent() {
  const { status, user } = useAuth();
  const { t } = useSettings();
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

  const navigate = useCallback((route: AppRoute, accountCloud = false) => {
    setCurrentRoute((prev) => {
      if (prev !== route) {
        try {
          window.history.pushState(null, '', route === '/account' && accountCloud ? '/account#cloud' : route);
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
      case '/account':
        return <AccountPage onNavigate={navigate} />;
      case '/shopping-list':
        return <ShoppingListPage onNavigate={navigate} />;
      case '/assistant':
        return <AssistantPage onNavigate={navigate} />;
    }
  };

  if (status === 'checking') return (
    <div className="min-h-screen bg-background text-foreground">
      <p role="status" className="mx-auto max-w-[1200px] px-4 py-10 text-sm text-muted-foreground sm:px-6">
        {t('Перевіряємо вхід…', 'Checking your session…')}
      </p>
    </div>
  );

  return (
    <UserDataScope uid={user?.uid}>
      <PersonalizationProvider>
        <PlannerProvider>
          <CartProvider>
            <CookbookProvider>
              <div className="flex min-h-screen flex-col bg-[#FDFCFA] dark:bg-[#111612] text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200">
                <Header currentRoute={currentRoute} onNavigate={navigate} />
                <StorageNotice />
                {currentRoute !== '/account' && <>
                  <GuestImportNotice open={() => navigate('/account', true)} />
                  <SyncAttentionNotice onOpen={() => navigate('/account', true)} className="mx-4 my-2 sm:mx-6" />
                </>}

                <main className="flex-1">
                  <PageLoadBoundary key={currentRoute}>
                    <Suspense fallback={<PageLoadFallback />}>{renderMainContent()}</Suspense>
                  </PageLoadBoundary>
                </main>

                <Footer onNavigate={navigate} />
              </div>
            </CookbookProvider>
          </CartProvider>
        </PlannerProvider>
      </PersonalizationProvider>
    </UserDataScope>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <MotionConfig reducedMotion="user">
        <AuthProvider><AppContent /></AuthProvider>
      </MotionConfig>
    </SettingsProvider>
  );
}
