import { useColorScheme } from 'react-native';

// ---------------------------------------------------------------------------
// Font families — loaded via expo-font in _layout.tsx
// Android ignores fontWeight when a named font is loaded, so each weight is
// its own family name.
// ---------------------------------------------------------------------------

export const fontFamily = {
  display: 'Literata_700Bold',
  displayMedium: 'Literata_600SemiBold',
  displayRegular: 'Literata_400Regular',
  body: 'Rubik_400Regular',
  bodyMedium: 'Rubik_500Medium',
  bodySemiBold: 'Rubik_600SemiBold',
  bodyBold: 'Rubik_700Bold',
} as const;

// ---------------------------------------------------------------------------
// Script detection — adapt typography for Latin, Cyrillic, and CJK content
// ---------------------------------------------------------------------------

export type Script = 'latin' | 'cyrillic' | 'cjk';

const CJK_RANGE = /[　-鿿豈-﫿\u{20000}-\u{2FA1F}]/u;
const CYRILLIC_RANGE = /[Ѐ-ӿԀ-ԯ]/;

export function detectScript(text: string): Script {
  if (CJK_RANGE.test(text)) return 'cjk';
  if (CYRILLIC_RANGE.test(text)) return 'cyrillic';
  return 'latin';
}

export const scriptTypography: Record<Script, {
  lineHeight: number;
  letterSpacing: number;
  fontSizeScale: number;
  fontFamily: string;
}> = {
  cjk: {
    lineHeight: 1.65,
    letterSpacing: 0,
    fontSizeScale: 0.9,
    fontFamily: 'System',
  },
  cyrillic: {
    lineHeight: 1.55,
    letterSpacing: -0.1,
    fontSizeScale: 1.0,
    fontFamily: fontFamily.displayRegular,
  },
  latin: {
    lineHeight: 1.4,
    letterSpacing: -0.2,
    fontSizeScale: 1.0,
    fontFamily: fontFamily.displayRegular,
  },
};

// ---------------------------------------------------------------------------
// Color palette — warm neutrals tinted toward forest green brand hue
// ---------------------------------------------------------------------------

const palette = {
  light: {
    bg: '#FAF8F5',
    surface: '#FFFFFE',
    surfaceAlt: '#F4F1EC',
    border: '#E8E4DD',
    borderStrong: '#D6D1C8',
    text: '#1A1612',
    textMuted: '#5C5549',
    textFaint: '#918980',
    primary: '#2D6A4F',
    primaryHover: '#1B4D38',
    primarySoft: '#E8F5EE',
    success: '#2D6A4F',
    successSoft: '#E8F5EE',
    warning: '#D4840A',
    warningSoft: '#FDF3E3',
    danger: '#B83B2E',
    dangerSoft: '#FCEEED',
    again: '#B83B2E',
    hard: '#D4840A',
    good: '#2D6A4F',
    easy: '#1B7A5C',
    shadow: 'rgba(26, 22, 18, 0.08)',
    onPrimary: '#FAFFF8',
    cardBg: '#FFFFFE',
  },
  dark: {
    bg: '#151210',
    surface: '#1F1C18',
    surfaceAlt: '#28241F',
    border: '#332E28',
    borderStrong: '#443D35',
    text: '#F5F2EE',
    textMuted: '#A89F94',
    textFaint: '#736B62',
    primary: '#52B788',
    primaryHover: '#6ECFA0',
    primarySoft: '#1A3328',
    success: '#52B788',
    successSoft: '#1A3328',
    warning: '#F4A930',
    warningSoft: '#3A2A11',
    danger: '#E87461',
    dangerSoft: '#3A1C18',
    again: '#E87461',
    hard: '#F4A930',
    good: '#52B788',
    easy: '#6ECFA0',
    shadow: 'rgba(0, 0, 0, 0.45)',
    onPrimary: '#F0FFF5',
    cardBg: '#1F1C18',
  },
};

// ---------------------------------------------------------------------------
// Spacing — 4pt scale with semantic names
// ---------------------------------------------------------------------------

export const space = {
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
  xl: 22,
  pill: 999,
} as const;

// ---------------------------------------------------------------------------
// Typography scale — fixed rem-equivalent, 1.25+ ratio between key steps
// ---------------------------------------------------------------------------

export const fontSize = {
  micro: 11,
  caption: 12,
  small: 14,
  body: 16,
  bodyLarge: 18,
  title: 22,
  display: 28,
  hero: 44,
} as const;

export const lineHeight = {
  tight: 1.2,
  normal: 1.4,
  relaxed: 1.55,
} as const;

// ---------------------------------------------------------------------------
// Theme hook
// ---------------------------------------------------------------------------

export type Palette = typeof palette.light;
export type Scheme = 'light' | 'dark';

export function useTheme(): { colors: Palette; scheme: Scheme } {
  const systemScheme = useColorScheme();
  // Import inline to avoid circular deps
  const { useThemeStore } = require('./stores/themeStore');
  const preference = useThemeStore((s: any) => s.preference);

  let scheme: Scheme;
  if (preference === 'light' || preference === 'dark') {
    scheme = preference;
  } else {
    scheme = systemScheme === 'dark' ? 'dark' : 'light';
  }
  return { colors: palette[scheme], scheme };
}
