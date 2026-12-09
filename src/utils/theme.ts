export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'devmate-theme';

export function getInitialTheme(storage?: Storage): ThemeMode {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const saved = store?.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyTheme(theme: ThemeMode, storage?: Storage): ThemeMode {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  store?.setItem(THEME_STORAGE_KEY, theme);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  return theme;
}

export function toggleThemeMode(current: ThemeMode, storage?: Storage): ThemeMode {
  const next: ThemeMode = current === 'light' ? 'dark' : 'light';
  return applyTheme(next, storage);
}
