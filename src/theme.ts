import { useColorScheme } from 'react-native';

// Tint neutrals toward the indigo brand hue. Even a hint of chroma in the
// "grays" creates subconscious cohesion across surfaces.
const palette = {
  light: {
    bg: '#F7F7FB',
    surface: '#FFFFFF',
    surfaceAlt: '#F2F2F8',
    border: '#E6E6EE',
    borderStrong: '#D5D5DF',
    text: '#0F0F1A',
    textMuted: '#5B5B6E',
    textFaint: '#9090A2',
    primary: '#4F46E5',
    primaryHover: '#4338CA',
    primarySoft: '#EEF0FF',
    success: '#16A34A',
    successSoft: '#E8F7EE',
    warning: '#D97706',
    warningSoft: '#FDF2E3',
    danger: '#DC2626',
    dangerSoft: '#FDECEC',
    // Rating button accents (kept stable across themes for muscle memory)
    again: '#DC2626',
    hard: '#D97706',
    good: '#16A34A',
    easy: '#4F46E5',
    shadow: 'rgba(15, 15, 26, 0.08)',
  },
  dark: {
    bg: '#0E0E14',
    surface: '#1A1A24',
    surfaceAlt: '#22222E',
    border: '#2A2A36',
    borderStrong: '#363645',
    text: '#F2F2F7',
    textMuted: '#9595A6',
    textFaint: '#6B6B7D',
    primary: '#7C73F0',
    primaryHover: '#9089F5',
    primarySoft: '#241F4D',
    success: '#4ADE80',
    successSoft: '#143523',
    warning: '#F59E0B',
    warningSoft: '#3A2811',
    danger: '#F87171',
    dangerSoft: '#3A1818',
    again: '#F87171',
    hard: '#F59E0B',
    good: '#4ADE80',
    easy: '#7C73F0',
    shadow: 'rgba(0, 0, 0, 0.5)',
  },
};

// 4pt scale. Use semantic names at call sites.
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

// Fixed rem-equivalent scale (app UI, not marketing). 1.25 ratio between
// adjacent steps for clear hierarchy.
export const fontSize = {
  micro: 11,
  caption: 12,
  small: 13,
  body: 15,
  bodyLarge: 17,
  title: 20,
  display: 26,
  hero: 44,
} as const;

export const lineHeight = {
  tight: 1.2,
  normal: 1.4,
  // Cyrillic with diacritics + sentence-length lines want extra room.
  relaxed: 1.55,
} as const;

export type Palette = typeof palette.light;
export type Scheme = 'light' | 'dark';

export function useTheme(): { colors: Palette; scheme: Scheme } {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: palette[scheme], scheme };
}
