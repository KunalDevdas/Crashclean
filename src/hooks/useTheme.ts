import { useCallback, useEffect, useState } from 'react';
import { applyTheme, getInitialTheme, ThemeMode, toggleThemeMode } from '../utils/theme';

/**
 * Custom hook managing persisted Dark/Light theme state.
 */
export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => toggleThemeMode(prev));
  }, []);

  return { theme, toggleTheme };
}
