import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CloudSync } from '@/src/lib/firebase/cloudSync';
import { readLocalValue, writeLocalValue } from '@/src/lib/localStorage';

export type AppLanguage = 'uk' | 'en';
export type AppTheme = 'light' | 'dark';

interface SettingsContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  t: (uk: string, en: string) => string;
  bindAccountSettings: (engine: CloudSync) => () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function getInitialLanguage(): AppLanguage {
  return readLocalValue('smakota-lang') === 'en' ? 'en' : 'uk';
}

function getInitialTheme(): AppTheme {
  return readLocalValue('smakota-theme') === 'dark' ? 'dark' : 'light';
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(getInitialLanguage);
  const [theme, setThemeState] = useState<AppTheme>(getInitialTheme);

  const cloud = useRef<CloudSync | null>(null);
  const current = useRef({ language, theme });
  current.current = { language, theme };

  const bindAccountSettings = useCallback((engine: CloudSync) => {
    cloud.current = engine;
    const update = () => {
      const storedLanguage = engine.storage.read('smakota-lang');
      const storedTheme = engine.storage.read('smakota-theme');
      setLanguageState(storedLanguage.ok && storedLanguage.value ? (storedLanguage.value === 'en' ? 'en' : 'uk') : getInitialLanguage());
      setThemeState(storedTheme.ok && storedTheme.value ? (storedTheme.value === 'dark' ? 'dark' : 'light') : getInitialTheme());
    };
    const unsubscribe = engine.subscribeStorage(update);
    update();
    return () => {
      unsubscribe();
      if (cloud.current !== engine) return;
      cloud.current = null;
      setLanguageState(getInitialLanguage());
      setThemeState(getInitialTheme());
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title =
      language === 'uk'
        ? 'Смакота — Домашні рецепти з наявних продуктів'
        : 'Smakota — Home Recipes from What You Have';
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    if (cloud.current) void cloud.current.setValue('smakota-lang', lang).catch(() => {});
    else { writeLocalValue('smakota-lang', lang); setLanguageState(lang); }
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(current.current.language === 'uk' ? 'en' : 'uk');
  }, [setLanguage]);

  const setTheme = useCallback((nextTheme: AppTheme) => {
    if (cloud.current) void cloud.current.setValue('smakota-theme', nextTheme).catch(() => {});
    else { writeLocalValue('smakota-theme', nextTheme); setThemeState(nextTheme); }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(current.current.theme === 'light' ? 'dark' : 'light');
  }, [setTheme]);

  const t = useCallback(
    (uk: string, en: string) => (language === 'uk' ? uk : en),
    [language]
  );

  const value = useMemo<SettingsContextValue>(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      theme,
      setTheme,
      toggleTheme,
      t,
      bindAccountSettings,
    }),
    [language, setLanguage, toggleLanguage, theme, setTheme, toggleTheme, t, bindAccountSettings]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return ctx;
}
