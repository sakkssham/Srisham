/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TrackMetadata } from './session-state.js';

export type TrackMoodCategory =
  | 'bollywood_romance'
  | 'upbeat_punjabi'
  | 'sufi_acoustic'
  | 'lofi_dreamy'
  | 'midnight_atmospheric';

export interface TrackMoodTheme {
  id: TrackMoodCategory;
  tag: string;
  primaryGlow: string;
  secondaryGlow: string;
  accentColor: string;
  backdropGradient: string;
  ambientCaustic: string;
}

const MOOD_THEMES: Record<TrackMoodCategory, TrackMoodTheme> = {
  bollywood_romance: {
    id: 'bollywood_romance',
    tag: 'BOLLYWOOD ROMANCE',
    primaryGlow: 'rgba(244, 63, 94, 0.28)', // Rose 500
    secondaryGlow: 'rgba(251, 146, 60, 0.22)', // Coral Orange
    accentColor: '#f43f5e',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(244, 63, 94, 0.26) 0%, rgba(251, 146, 60, 0.16) 35%, rgba(96, 165, 250, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 18% 75%, rgba(96, 165, 250, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 82% 80%, rgba(244, 63, 94, 0.20) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(15, 10, 25, 0.95) 0%, #030206 100%)
    `,
    ambientCaustic: 'rgba(255, 180, 195, 0.12)',
  },
  upbeat_punjabi: {
    id: 'upbeat_punjabi',
    tag: 'UPBEAT PASSION',
    primaryGlow: 'rgba(168, 85, 247, 0.28)', // Purple
    secondaryGlow: 'rgba(236, 72, 153, 0.24)', // Pink
    accentColor: '#ec4899',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(168, 85, 247, 0.26) 0%, rgba(236, 72, 153, 0.18) 35%, rgba(249, 115, 22, 0.12) 65%, transparent 85%),
      radial-gradient(circle at 15% 75%, rgba(236, 72, 153, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 85% 80%, rgba(168, 85, 247, 0.20) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(20, 10, 30, 0.95) 0%, #030206 100%)
    `,
    ambientCaustic: 'rgba(240, 180, 255, 0.12)',
  },
  sufi_acoustic: {
    id: 'sufi_acoustic',
    tag: 'SOULFUL SUFI',
    primaryGlow: 'rgba(245, 158, 11, 0.26)', // Amber
    secondaryGlow: 'rgba(16, 185, 129, 0.20)', // Emerald
    accentColor: '#fbbf24',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(245, 158, 11, 0.24) 0%, rgba(16, 185, 129, 0.15) 40%, rgba(217, 119, 6, 0.10) 70%, transparent 85%),
      radial-gradient(circle at 15% 75%, rgba(16, 185, 129, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 85% 80%, rgba(245, 158, 11, 0.18) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(15, 22, 15, 0.95) 0%, #030206 100%)
    `,
    ambientCaustic: 'rgba(255, 230, 180, 0.12)',
  },
  lofi_dreamy: {
    id: 'lofi_dreamy',
    tag: 'DREAMY NOSTALGIA',
    primaryGlow: 'rgba(139, 92, 246, 0.28)', // Violet
    secondaryGlow: 'rgba(56, 189, 248, 0.22)', // Sky
    accentColor: '#8b5cf6',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(139, 92, 246, 0.26) 0%, rgba(56, 189, 248, 0.16) 40%, rgba(167, 139, 250, 0.12) 70%, transparent 85%),
      radial-gradient(circle at 15% 75%, rgba(56, 189, 248, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 85% 80%, rgba(139, 92, 246, 0.20) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(12, 15, 30, 0.95) 0%, #030206 100%)
    `,
    ambientCaustic: 'rgba(210, 220, 255, 0.12)',
  },
  midnight_atmospheric: {
    id: 'midnight_atmospheric',
    tag: 'MIDNIGHT DRIFT',
    primaryGlow: 'rgba(59, 130, 246, 0.28)', // Blue
    secondaryGlow: 'rgba(20, 184, 166, 0.22)', // Teal
    accentColor: '#38bdf8',
    backdropGradient: `
      radial-gradient(circle at 50% 18%, rgba(59, 130, 246, 0.26) 0%, rgba(20, 184, 166, 0.16) 40%, rgba(30, 58, 138, 0.14) 70%, transparent 85%),
      radial-gradient(circle at 15% 75%, rgba(20, 184, 166, 0.18) 0%, transparent 55%),
      radial-gradient(circle at 85% 80%, rgba(59, 130, 246, 0.20) 0%, transparent 60%),
      radial-gradient(circle at 50% 50%, rgba(8, 15, 25, 0.95) 0%, #030206 100%)
    `,
    ambientCaustic: 'rgba(190, 230, 255, 0.12)',
  },
};

/**
 * Derives the contextual audio mood and chromatic profile from track metadata
 * (e.g. genre tags, title keywords, artist style, or Spotify descriptors).
 */
export function deriveTrackMood(track?: Partial<TrackMetadata> | null): TrackMoodTheme {
  if (!track) return MOOD_THEMES.bollywood_romance;

  const textToSearch = [
    track.title || '',
    track.artist || '',
    track.genre || '',
  ].join(' ').toLowerCase();

  // 1. Upbeat / Punjabi Energy
  if (
    /karan aujla|honey singh|badshah|ikky|diljit|lancer|addi sunni|brown rang|oscar|dance|remix|upbeat|party|punjabi beat/i.test(
      textToSearch
    )
  ) {
    return MOOD_THEMES.upbeat_punjabi;
  }

  // 2. Sufi / Acoustic / Folk
  if (
    /sartaaj|satinder|udaariyan|soch|acoustic|sufi|unplugged|flute|soul|ghazal/i.test(
      textToSearch
    )
  ) {
    return MOOD_THEMES.sufi_acoustic;
  }

  // 3. Dreamy / Lo-Fi
  if (/lofi|lo-fi|chill|dream|nostalgic|rain|taare|barsaat/i.test(textToSearch)) {
    return MOOD_THEMES.lofi_dreamy;
  }

  // 4. Midnight / Dark Atmospheric
  if (/midnight|night|dark|drift|synth|ambient|deep/i.test(textToSearch)) {
    return MOOD_THEMES.midnight_atmospheric;
  }

  // Default: Pure Bollywood Romance (Tum Hi Ho, Sanam Re, Enna Sona, etc.)
  return MOOD_THEMES.bollywood_romance;
}
