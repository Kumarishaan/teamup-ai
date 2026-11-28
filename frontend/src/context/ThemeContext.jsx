import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);
const KEY = 'teamup.theme';

function readStored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  } catch {
    return 'system';
  }
}

const systemDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Light/dark/system theme, persisted on the device (localStorage survives in the Android WebView). */
export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(readStored);
  const [resolved, setResolved] = useState(() => (preference === 'system' ? (systemDark() ? 'dark' : 'light') : preference));

  useEffect(() => {
    const apply = () => {
      const next = preference === 'system' ? (systemDark() ? 'dark' : 'light') : preference;
      setResolved(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#14151f' : '#f8f8fc');
    };
    apply();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [preference]);

  const setTheme = useCallback((value) => {
    setPreference(value);
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const value = useMemo(() => ({ preference, resolved, setTheme }), [preference, resolved, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
