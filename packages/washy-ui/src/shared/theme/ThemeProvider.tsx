import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import {
  colorsByTheme,
  type ColorPalette,
  type ResolvedTheme,
  type ThemeMode,
} from './tokens';

const STORAGE_KEY = 'washy:theme-mode';

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  colors: ColorPalette;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  resolvedTheme: 'dark',
  colors: colorsByTheme.dark,
  setMode: () => {},
});

function readStoredMode(): ThemeMode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // Ignore storage errors (private mode / restricted context)
  }
  return 'system';
}

function writeStoredMode(mode: ThemeMode): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode());

  const resolvedTheme: ResolvedTheme =
    mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;

  const colors = colorsByTheme[resolvedTheme];

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    writeStoredMode(next);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const styleId = 'washy-web-surface';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    styleEl.textContent = `
      @font-face {
        font-family: "Plus Jakarta Sans";
        font-style: normal;
        font-weight: 600;
        font-display: swap;
        src: url("/fonts/plus-jakarta-sans-latin-600.woff2") format("woff2");
      }
      @font-face {
        font-family: "Plus Jakarta Sans";
        font-style: normal;
        font-weight: 700;
        font-display: swap;
        src: url("/fonts/plus-jakarta-sans-latin-700.woff2") format("woff2");
      }
      @font-face {
        font-family: "Atkinson Hyperlegible Next";
        font-style: normal;
        font-weight: 400;
        font-display: swap;
        src: url("/fonts/atkinson-hyperlegible-next-latin-400.woff2") format("woff2");
      }
      @font-face {
        font-family: "Atkinson Hyperlegible Next";
        font-style: normal;
        font-weight: 600;
        font-display: swap;
        src: url("/fonts/atkinson-hyperlegible-next-latin-600.woff2") format("woff2");
      }
      @font-face {
        font-family: "Atkinson Hyperlegible Next";
        font-style: normal;
        font-weight: 700;
        font-display: swap;
        src: url("/fonts/atkinson-hyperlegible-next-latin-700.woff2") format("woff2");
      }
      :root {
        color-scheme: ${resolvedTheme};
        background-color: ${colors.canvas};
      }
      body {
        background-color: ${colors.canvas};
        color: ${colors.ink};
        caret-color: ${colors.accent};
      }
      ::selection {
        background-color: ${colors.accent};
        color: ${colors.onAccent};
      }
      :focus-visible {
        outline: 2px solid ${colors.focusRing};
        outline-offset: 2px;
      }
      ::-webkit-scrollbar {
        width: 10px;
        height: 10px;
      }
      ::-webkit-scrollbar-track {
        background: ${colors.canvas};
      }
      ::-webkit-scrollbar-thumb {
        background: ${colors.borderInteractive};
        border-radius: 9999px;
      }
    `;
  }, [colors, resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolvedTheme, colors, setMode }),
    [mode, resolvedTheme, colors, setMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
