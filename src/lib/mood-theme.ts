/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TrackMetadata } from './session-state.js';
import { deriveTrackMood, TrackMoodTheme } from './track-mood.js';

export type LiquidGlassMood = 'auto' | 'serene' | 'passion' | 'cosmic' | 'sunset';

export interface MoodThemeDefinition {
  id: LiquidGlassMood;
  name: string;
  subtitle: string;
  tag: string;
  accentColor: string;
  primaryGlow: string;
  secondaryGlow: string;
  cardBg: string;
  cardBorder: string;
  cardBorderTop: string;
  orbBg: string;
  orbBorder: string;
  orbBorderTop: string;
  pillBg: string;
  pillBorder: string;
  pillBorderTop: string;
  backdropGradient: string;
  sampleGradient: string;
}

export const MOOD_DEFINITIONS: Record<Exclude<LiquidGlassMood, 'auto'>, MoodThemeDefinition> = {
  serene: {
    id: 'serene',
    name: 'Serene',
    subtitle: 'Blues & Teals',
    tag: 'SERENE WATERS',
    accentColor: '#38bdf8', // Sky 400
    primaryGlow: 'rgba(56, 189, 248, 0.32)',
    secondaryGlow: 'rgba(20, 184, 166, 0.24)',
    cardBg: `linear-gradient(
      145deg,
      rgba(56, 189, 248, 0.12) 0%,
      rgba(20, 184, 166, 0.06) 45%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    cardBorder: 'rgba(56, 189, 248, 0.18)',
    cardBorderTop: 'rgba(186, 230, 253, 0.58)',
    orbBg: `radial-gradient(
      circle at 30% 24%,
      rgba(56, 189, 248, 0.15) 0%,
      rgba(20, 184, 166, 0.07) 52%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    orbBorder: 'rgba(56, 189, 248, 0.24)',
    orbBorderTop: 'rgba(186, 230, 253, 0.70)',
    pillBg: `linear-gradient(
      135deg,
      rgba(56, 189, 248, 0.14) 0%,
      rgba(20, 184, 166, 0.06) 52%,
      rgba(255, 255, 255, 0.05) 100%
    )`,
    pillBorder: 'rgba(56, 189, 248, 0.22)',
    pillBorderTop: 'rgba(125, 211, 252, 0.60)',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(56, 189, 248, 0.28) 0%, rgba(20, 184, 166, 0.18) 35%, rgba(30, 58, 138, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 18% 75%, rgba(20, 184, 166, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 82% 80%, rgba(56, 189, 248, 0.20) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(8, 18, 32, 0.96) 0%, #020610 100%)
    `,
    sampleGradient: 'linear-gradient(135deg, #0284c7 0%, #14b8a6 100%)',
  },

  passion: {
    id: 'passion',
    name: 'Passion',
    subtitle: 'Pinks & Reds',
    tag: 'DEEP PASSION',
    accentColor: '#f43f5e', // Rose 500
    primaryGlow: 'rgba(244, 63, 94, 0.32)',
    secondaryGlow: 'rgba(225, 29, 72, 0.24)',
    cardBg: `linear-gradient(
      145deg,
      rgba(244, 63, 94, 0.13) 0%,
      rgba(225, 29, 72, 0.06) 45%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    cardBorder: 'rgba(244, 63, 94, 0.20)',
    cardBorderTop: 'rgba(254, 205, 211, 0.58)',
    orbBg: `radial-gradient(
      circle at 30% 24%,
      rgba(251, 113, 133, 0.15) 0%,
      rgba(244, 63, 94, 0.07) 52%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    orbBorder: 'rgba(244, 63, 94, 0.26)',
    orbBorderTop: 'rgba(255, 228, 230, 0.72)',
    pillBg: `linear-gradient(
      135deg,
      rgba(244, 63, 94, 0.14) 0%,
      rgba(251, 113, 133, 0.06) 52%,
      rgba(255, 255, 255, 0.05) 100%
    )`,
    pillBorder: 'rgba(244, 63, 94, 0.24)',
    pillBorderTop: 'rgba(254, 205, 211, 0.62)',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(244, 63, 94, 0.28) 0%, rgba(225, 29, 72, 0.18) 35%, rgba(136, 19, 55, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 18% 75%, rgba(225, 29, 72, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 82% 80%, rgba(244, 63, 94, 0.22) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(28, 8, 16, 0.96) 0%, #060104 100%)
    `,
    sampleGradient: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
  },

  cosmic: {
    id: 'cosmic',
    name: 'Cosmic',
    subtitle: 'Purples & Deep Blues',
    tag: 'COSMIC NEBULA',
    accentColor: '#c084fc', // Purple 400
    primaryGlow: 'rgba(168, 85, 247, 0.32)',
    secondaryGlow: 'rgba(99, 102, 241, 0.24)',
    cardBg: `linear-gradient(
      145deg,
      rgba(168, 85, 247, 0.12) 0%,
      rgba(99, 102, 241, 0.06) 45%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    cardBorder: 'rgba(168, 85, 247, 0.20)',
    cardBorderTop: 'rgba(233, 213, 255, 0.55)',
    orbBg: `radial-gradient(
      circle at 30% 24%,
      rgba(192, 132, 252, 0.15) 0%,
      rgba(129, 140, 248, 0.07) 52%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    orbBorder: 'rgba(168, 85, 247, 0.26)',
    orbBorderTop: 'rgba(243, 232, 255, 0.70)',
    pillBg: `linear-gradient(
      135deg,
      rgba(168, 85, 247, 0.14) 0%,
      rgba(99, 102, 241, 0.06) 52%,
      rgba(255, 255, 255, 0.05) 100%
    )`,
    pillBorder: 'rgba(168, 85, 247, 0.22)',
    pillBorderTop: 'rgba(233, 213, 255, 0.60)',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(168, 85, 247, 0.28) 0%, rgba(99, 102, 241, 0.18) 35%, rgba(67, 56, 202, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 18% 75%, rgba(99, 102, 241, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 82% 80%, rgba(168, 85, 247, 0.22) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(18, 10, 32, 0.96) 0%, #030109 100%)
    `,
    sampleGradient: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
  },

  sunset: {
    id: 'sunset',
    name: 'Sunset Glow',
    subtitle: 'Corals & Warm Amber',
    tag: 'SUNSET EMBER',
    accentColor: '#fb923c', // Orange 400
    primaryGlow: 'rgba(251, 146, 60, 0.32)',
    secondaryGlow: 'rgba(245, 158, 11, 0.24)',
    cardBg: `linear-gradient(
      145deg,
      rgba(251, 146, 60, 0.13) 0%,
      rgba(245, 158, 11, 0.06) 45%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    cardBorder: 'rgba(251, 146, 60, 0.20)',
    cardBorderTop: 'rgba(254, 215, 170, 0.58)',
    orbBg: `radial-gradient(
      circle at 30% 24%,
      rgba(253, 186, 116, 0.15) 0%,
      rgba(249, 115, 22, 0.07) 52%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    orbBorder: 'rgba(251, 146, 60, 0.26)',
    orbBorderTop: 'rgba(255, 237, 213, 0.70)',
    pillBg: `linear-gradient(
      135deg,
      rgba(251, 146, 60, 0.14) 0%,
      rgba(245, 158, 11, 0.06) 52%,
      rgba(255, 255, 255, 0.05) 100%
    )`,
    pillBorder: 'rgba(251, 146, 60, 0.24)',
    pillBorderTop: 'rgba(254, 215, 170, 0.62)',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(251, 146, 60, 0.28) 0%, rgba(245, 158, 11, 0.18) 35%, rgba(180, 83, 9, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 18% 75%, rgba(245, 158, 11, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 82% 80%, rgba(251, 146, 60, 0.22) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(28, 14, 8, 0.96) 0%, #060201 100%)
    `,
    sampleGradient: 'linear-gradient(135deg, #fb923c 0%, #f59e0b 100%)',
  },
};

/**
 * Resolves the active mood theme, incorporating track metadata when 'auto' is selected.
 */
export function resolveMoodTheme(
  mood: LiquidGlassMood = 'auto',
  track?: Partial<TrackMetadata> | null
): MoodThemeDefinition {
  if (mood !== 'auto' && MOOD_DEFINITIONS[mood]) {
    return MOOD_DEFINITIONS[mood];
  }

  // Derive dynamic track mood
  const tm: TrackMoodTheme = deriveTrackMood(track);

  return {
    id: 'auto',
    name: 'Auto Sync',
    subtitle: 'Synced with Track',
    tag: tm.tag,
    accentColor: tm.accentColor,
    primaryGlow: tm.primaryGlow,
    secondaryGlow: tm.secondaryGlow,
    cardBg: `linear-gradient(
      145deg,
      rgba(255, 255, 255, 0.11) 0%,
      rgba(255, 255, 255, 0.05) 45%,
      rgba(255, 255, 255, 0.07) 100%
    )`,
    cardBorder: 'rgba(255, 255, 255, 0.14)',
    cardBorderTop: 'rgba(255, 255, 255, 0.56)',
    orbBg: `radial-gradient(
      circle at 30% 24%,
      rgba(255, 255, 255, 0.15) 0%,
      rgba(255, 255, 255, 0.06) 52%,
      rgba(255, 255, 255, 0.04) 100%
    )`,
    orbBorder: 'rgba(255, 255, 255, 0.20)',
    orbBorderTop: 'rgba(255, 255, 255, 0.65)',
    pillBg: `linear-gradient(
      135deg,
      rgba(255, 255, 255, 0.12) 0%,
      rgba(255, 255, 255, 0.05) 52%,
      rgba(255, 255, 255, 0.08) 100%
    )`,
    pillBorder: 'rgba(255, 255, 255, 0.18)',
    pillBorderTop: 'rgba(255, 255, 255, 0.55)',
    backdropGradient: tm.backdropGradient,
    sampleGradient: 'linear-gradient(135deg, #f43f5e 0%, #38bdf8 100%)',
  };
}

/**
 * Generates inline CSS custom properties dictionary to bind to root or card container.
 */
export function getMoodCssVariables(theme: MoodThemeDefinition): React.CSSProperties {
  return {
    ['--liquid-glass-card-bg' as any]: theme.cardBg,
    ['--liquid-glass-card-border' as any]: theme.cardBorder,
    ['--liquid-glass-card-border-top' as any]: theme.cardBorderTop,
    ['--liquid-glass-orb-bg' as any]: theme.orbBg,
    ['--liquid-glass-orb-border' as any]: theme.orbBorder,
    ['--liquid-glass-orb-border-top' as any]: theme.orbBorderTop,
    ['--liquid-glass-pill-bg' as any]: theme.pillBg,
    ['--liquid-glass-pill-border' as any]: theme.pillBorder,
    ['--liquid-glass-pill-border-top' as any]: theme.pillBorderTop,
    ['--liquid-glass-accent' as any]: theme.accentColor,
    ['--liquid-glass-primary-glow' as any]: theme.primaryGlow,
    ['--liquid-glass-secondary-glow' as any]: theme.secondaryGlow,
  };
}
