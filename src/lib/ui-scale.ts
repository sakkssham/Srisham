/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type UiScalePresetId = 'compact' | 'snug' | 'standard' | 'large';

export interface UiScalePreset {
  id: UiScalePresetId;
  label: string;
  percent: number;
  scale: number;
  description: string;
}

export const UI_SCALE_STORAGE_KEY = 'synctwo_ui_scale_v1';
export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.12;

export const UI_SCALE_PRESETS: UiScalePreset[] = [
  {
    id: 'compact',
    label: 'Compact',
    percent: 85,
    scale: 0.85,
    description: 'Fits comfortably on smaller or high-DPI screens',
  },
  {
    id: 'snug',
    label: 'Snug',
    percent: 92,
    scale: 0.92,
    description: 'Balanced proportions for Android & iPhone',
  },
  {
    id: 'standard',
    label: 'Standard',
    percent: 100,
    scale: 1.0,
    description: 'Default editorial rhythm and generous whitespace',
  },
  {
    id: 'large',
    label: 'Large',
    percent: 108,
    scale: 1.08,
    description: 'Larger controls and easier reading',
  },
];

export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.max(UI_SCALE_MIN, Math.min(UI_SCALE_MAX, value));
  return Math.round(clamped * 100) / 100;
}

export function getDefaultUiScale(viewportWidth?: number, viewportHeight?: number): number {
  const w =
    typeof viewportWidth === 'number'
      ? viewportWidth
      : typeof window !== 'undefined'
      ? window.innerWidth
      : 1024;
  const h =
    typeof viewportHeight === 'number'
      ? viewportHeight
      : typeof window !== 'undefined'
      ? window.innerHeight
      : 768;

  // Compact mobile phones (iPhone 6/SE, narrow Android displays) start slightly tighter by default
  if (w > 0 && (w <= 385 || h <= 700)) {
    return 0.88;
  }
  if (w > 0 && w <= 430) {
    return 0.94;
  }
  return 1.0;
}

export function loadSavedUiScale(): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(UI_SCALE_STORAGE_KEY) : null;
    if (raw !== null) {
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed)) {
        return clampUiScale(parsed);
      }
    }
  } catch {
    // ignore storage failures
  }
  return getDefaultUiScale();
}

export function saveUiScale(scale: number): number {
  const clamped = clampUiScale(scale);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_SCALE_STORAGE_KEY, clamped.toFixed(2));
    }
  } catch {
    // ignore storage failures
  }
  return clamped;
}

export function getClosestPresetId(scale: number): UiScalePresetId {
  let closest = UI_SCALE_PRESETS[2];
  let bestDiff = Infinity;
  for (const preset of UI_SCALE_PRESETS) {
    const diff = Math.abs(preset.scale - scale);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = preset;
    }
  }
  return closest.id;
}

export function applyUiScaleToDocument(scale: number): number {
  const clamped = clampUiScale(scale);
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.style.setProperty('--ui-scale', clamped.toFixed(2));
    root.setAttribute('data-ui-scale', getClosestPresetId(clamped));
  }
  return clamped;
}
