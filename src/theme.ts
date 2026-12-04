import { useColorScheme } from 'react-native';

/** macOS-style semantic colours, light and dark. */
const light = {
  dark: false,
  window: '#EEEEF0',
  label: '#1D1D1F',
  secondary: 'rgba(60,60,67,0.62)',
  tertiary: 'rgba(60,60,67,0.32)',
  separator: 'rgba(60,60,67,0.16)',
  glass: 'rgba(255,255,255,0.66)',
  glassEdge: 'rgba(255,255,255,0.85)',
  hairline: 'rgba(0,0,0,0.08)',
  control: '#FFFFFF',
  controlTrack: 'rgba(118,118,128,0.12)',
  accent: '#007AFF',
  onAccent: '#FFFFFF',
  green: '#28CD41',
  orange: '#FF9500',
  red: '#FF3B30',
  aurora: ['#7AB8FF', '#B9A6FF', '#8FE3D0'] as [string, string, string],
  shadow: 'rgba(0,0,0,0.12)',
};

const dark: typeof light = {
  dark: true,
  window: '#161618',
  label: '#F5F5F7',
  secondary: 'rgba(235,235,245,0.6)',
  tertiary: 'rgba(235,235,245,0.28)',
  separator: 'rgba(84,84,88,0.55)',
  glass: 'rgba(44,44,48,0.62)',
  glassEdge: 'rgba(255,255,255,0.10)',
  hairline: 'rgba(0,0,0,0.5)',
  control: 'rgba(255,255,255,0.14)',
  controlTrack: 'rgba(118,118,128,0.24)',
  accent: '#0A84FF',
  onAccent: '#FFFFFF',
  green: '#32D74B',
  orange: '#FF9F0A',
  red: '#FF453A',
  aurora: ['#1F4E8C', '#4B3A8F', '#1C5E55'] as [string, string, string],
  shadow: 'rgba(0,0,0,0.5)',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const radius = { sm: 8, md: 12, lg: 18, xl: 26 };

/** Inter weights. Custom fonts ignore fontWeight on Android, so each weight is its own family. */
export const font = {
  extraLight: 'Inter_200ExtraLight',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export const type = {
  largeTitle: { fontFamily: font.bold, fontSize: 30, letterSpacing: -0.6 },
  title: { fontFamily: font.semibold, fontSize: 21, letterSpacing: -0.3 },
  headline: { fontFamily: font.semibold, fontSize: 16, letterSpacing: -0.2 },
  body: { fontFamily: font.regular, fontSize: 16, letterSpacing: -0.2 },
  callout: { fontFamily: font.regular, fontSize: 15, letterSpacing: -0.1 },
  footnote: { fontFamily: font.regular, fontSize: 13 },
  caption: { fontFamily: font.semibold, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' as const },
};
