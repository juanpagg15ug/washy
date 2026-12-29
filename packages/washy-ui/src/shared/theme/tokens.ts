import { Platform } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface ColorPalette {
  canvas: string;
  surface: string;
  surfaceElevated: string;
  ink: string;
  muted: string;
  borderSubtle: string;
  borderInteractive: string;
  primary: string;
  primaryHover: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  focusRing: string;
  danger: string;
  onDanger: string;
  disabledBg: string;
  disabledBorder: string;
  disabledInk: string;
  overlayScrim: string;
  statusViableBg: string;
  statusViableBorder: string;
  statusViableInk: string;
  statusCautionBg: string;
  statusCautionBorder: string;
  statusCautionInk: string;
  statusAlertBg: string;
  statusAlertBorder: string;
  statusAlertInk: string;
}

/**
 * Paleta clara: Patio Soleado (legibilidad real al sol).
 * Paridad 1:1 con DESIGN.md v1.1.0.
 */
export const lightColors: ColorPalette = {
  canvas: '#F6F2EA',
  surface: '#FFFDF9',
  surfaceElevated: '#EDE7DC',
  ink: '#1C1915',
  muted: '#5C554C',
  borderSubtle: '#DDD5C7',
  borderInteractive: '#787066',
  primary: '#1C1915',
  primaryHover: '#332E27',
  onPrimary: '#FAF7F0',
  accent: '#1F6E68',
  onAccent: '#FFFDF9',
  focusRing: '#9A5B13',
  danger: '#9F2337',
  onDanger: '#FFF5F6',
  disabledBg: '#EAE4D8',
  disabledBorder: '#D2C9B9',
  disabledInk: '#6B645B',
  overlayScrim: 'rgba(28, 25, 21, 0.56)',
  statusViableBg: '#E3F2EC',
  statusViableBorder: '#2B7A62',
  statusViableInk: '#14493A',
  statusCautionBg: '#FCF2DB',
  statusCautionBorder: '#A66E12',
  statusCautionInk: '#5E3C06',
  statusAlertBg: '#FBE5E8',
  statusAlertBorder: '#B23648',
  statusAlertInk: '#6E1826',
};

/**
 * Paleta oscura: Tarde Tranquila (baja estimulación nocturna).
 * Paridad 1:1 con DESIGN.md v1.1.0.
 */
export const darkColors: ColorPalette = {
  canvas: '#161513',
  surface: '#211F1C',
  surfaceElevated: '#2B2824',
  ink: '#F4F0E8',
  muted: '#B9B2A6',
  borderSubtle: '#332F2A',
  borderInteractive: '#736C62',
  primary: '#E8DFCF',
  primaryHover: '#D7CCB8',
  onPrimary: '#161513',
  accent: '#4BA39C',
  onAccent: '#121817',
  focusRing: '#F2C97D',
  danger: '#9F2337',
  onDanger: '#FFF5F6',
  disabledBg: '#1D1B18',
  disabledBorder: '#332F2A',
  disabledInk: '#8C857A',
  overlayScrim: 'rgba(12, 11, 10, 0.72)',
  statusViableBg: '#162B24',
  statusViableBorder: '#3B7A63',
  statusViableInk: '#8CE0BE',
  statusCautionBg: '#2E2412',
  statusCautionBorder: '#9E7324',
  statusCautionInk: '#F5CE73',
  statusAlertBg: '#36191D',
  statusAlertBorder: '#A84A58',
  statusAlertInk: '#F9A8B4',
};

export const colorsByTheme: Record<ResolvedTheme, ColorPalette> = {
  light: lightColors,
  dark: darkColors,
};

export const fontFamilies = {
  display: Platform.OS === 'web' ? '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif' : undefined,
  body: Platform.OS === 'web' ? '"Atkinson Hyperlegible Next", system-ui, -apple-system, sans-serif' : undefined,
} as const;

export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, fontFamily: fontFamilies.display },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, fontFamily: fontFamilies.display },
  section: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const, fontFamily: fontFamilies.display },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const, fontFamily: fontFamilies.body },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const, fontFamily: fontFamilies.body },
  meta: { fontSize: 12, lineHeight: 17, fontWeight: '500' as const, fontFamily: fontFamilies.body },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const layout = {
  topbarHeight: 64,
  hitboxMin: 48,
  primaryCtaMinHeight: 64,
  compactCtaMinHeight: 48,
  contentMaxWidth: 520,
} as const;

export const motion = {
  fast: 120,
  normal: 200,
  reduced: 0,
} as const;

export const iconTokens = {
  strokeWidth: 1.75,
  sm: 16,
  md: 20,
  lg: 24,
} as const;
