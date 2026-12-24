// Visual basics. "Athletic energy, not medical" (CLAUDE.md §2): deep field
// green with a bright accent, high contrast, big tap targets.

import { Platform } from 'react-native';

export const Colors = {
  brand: '#0F2A1D',        // deep field green: primary buttons, headers
  brandText: '#FFFFFF',
  accent: '#B8F04A',       // bright lime: progress, selected checkmarks
  accentText: '#0F2A1D',
  text: '#111814',
  textMuted: '#4A5650',    // 7:1 contrast on white
  background: '#FFFFFF',
  surface: '#F2F5F3',
  border: '#C9D2CD',
  selected: '#E3F7C2',
  attention: '#FFE08A',
  danger: '#B3261E',
  dangerSurface: '#FCE8E6',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

// At least 48 points tall, for one-handed use (CLAUDE.md §20).
export const TapTarget = 52;

// Desktop web shows the same screens, centered, with a comfortable width.
export const MaxContentWidth = 720;

export const Fonts = Platform.select({
  web: { sans: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif' },
  default: { sans: undefined },
});
