import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PERSONAL_KEYS } from '@/src/lib/accountOptions';
import type { CloudSync } from '@/src/lib/firebase/cloudSync';
import { parseStoredState, readLocalValue, writeLocalValue } from '@/src/lib/localStorage';

export type AppLanguage = 'uk' | 'en';
export type AppTheme = 'light' | 'dark';
export type ThemeMode = AppTheme | 'system';

interface SettingsContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  theme: AppTheme;
  themeMode: ThemeMode;
  setTheme: (theme: ThemeMode) => Promise<boolean>;
  toggleTheme: () => void;
  t: (uk: string, en: string) => string;
  bindAccountSettings: (engine: CloudSync) => () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function getInitialLanguage(): AppLanguage {
  return readLocalValue('smakota-lang') === 'en' ? 'en' : 'uk';
}

function readTheme(value: string | null): ThemeMode {
  return value === 'dark' || value === 'system' ? value : 'light';
}

function getInitialTheme(): ThemeMode {
  return readTheme(readLocalValue('smakota-theme'));
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(getInitialLanguage);
  const [themeMode, setThemeState] = useState<ThemeMode>(getInitialTheme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);

  const cloud = useRef<CloudSync | null>(null);
  const current = useRef({ language, theme });
  current.current = { language, theme };

  const bindAccountSettings = useCallback((engine: CloudSync) => {
    cloud.current = engine;
    const update = () => {
      const storedLanguage = engine.storage.read('smakota-lang');
      const storedTheme = engine.storage.read('smakota-theme');
      setLanguageState(storedLanguage.ok && storedLanguage.value ? (storedLanguage.value === 'en' ? 'en' : 'uk') : getInitialLanguage());
      const app = engine.storage.read(PERSONAL_KEYS.appPreferences);
      const system = app.ok && app.value && parseStoredState(app.value, [1]).systemTheme === true;
      setThemeState(system ? 'system' : storedTheme.ok && storedTheme.value ? readTheme(storedTheme.value) : getInitialTheme());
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

  const setTheme = useCallback(async (nextTheme: ThemeMode) => {
    const engine = cloud.current;
    if (!engine) {
      const saved = writeLocalValue('smakota-theme', nextTheme);
      if (saved) setThemeState(nextTheme);
      return saved;
    }
    try {
      if (nextTheme !== 'system' && !await engine.setValue('smakota-theme', nextTheme)) return false;
      return await engine.setValue(PERSONAL_KEYS.appPreferences, (raw) => {
        const data = parseStoredState(raw, [1]);
        return JSON.stringify({ version: 1, data: { recommendations: data.recommendations !== false,
          avatar: data.avatar === 'initials' ? 'initials' : 'provider', systemTheme: nextTheme === 'system' } });
      });
    } catch { return false; }
  }, []);

  const toggleTheme = useCallback(() => {
    void setTheme(current.current.theme === 'light' ? 'dark' : 'light');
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
      themeMode,
      setTheme,
      toggleTheme,
      t,
      bindAccountSettings,
    }),
    [language, setLanguage, toggleLanguage, theme, themeMode, setTheme, toggleTheme, t, bindAccountSettings]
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
