import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
export type ExplanationLang = 'fr' | 'en';

const THEME_KEY = 'hall40.theme';
const LANG_KEY = 'hall40.explanationLang';

interface Prefs {
  theme: ThemePref;
  resolvedTheme: 'light' | 'dark';
  setTheme: (t: ThemePref) => void;
  explanationLang: ExplanationLang;
  setExplanationLang: (l: ExplanationLang) => void;
}

const PrefsContext = createContext<Prefs | null>(null);

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePref>(() => readStored(THEME_KEY, ['light', 'dark', 'system'] as const, 'system'));
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);
  const [explanationLang, setLangState] = useState<ExplanationLang>(() => readStored(LANG_KEY, ['fr', 'en'] as const, 'fr'));

  useEffect(() => {
    const mq = darkQuery();
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  const setTheme = useCallback((t: ThemePref) => {
    setThemeState(t);
    try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode: keep in memory */ }
  }, []);

  const setExplanationLang = useCallback((l: ExplanationLang) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, explanationLang, setExplanationLang }),
    [theme, resolvedTheme, setTheme, explanationLang, setExplanationLang],
  );
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Prefs {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs must be used inside PrefsProvider');
  return ctx;
}
