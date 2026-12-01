import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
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

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    writeLocalValue('smakota-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title =
      language === 'uk'
        ? 'Смакота — Домашні рецепти з наявних продуктів'
        : 'Smakota — Home Recipes from What You Have';
    writeLocalValue('smakota-lang', language);
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => (prev === 'uk' ? 'en' : 'uk'));
  }, []);

  const setTheme = useCallback((nextTheme: AppTheme) => {
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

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
    }),
    [language, setLanguage, toggleLanguage, theme, setTheme, toggleTheme, t]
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
