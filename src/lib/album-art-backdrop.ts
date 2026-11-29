/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TrackMetadata } from './session-state.js';
import { deriveTrackMood, TrackMoodCategory } from './track-mood.js';

export interface MoodAtmosphereProfile {
  blurMultiplier: number;
  saturationMultiplier: number;
  orbOpacityScale: number;
  label: string;
}

export const MOOD_ATMOSPHERE_MODULATION: Record<TrackMoodCategory, MoodAtmosphereProfile> = {
  bollywood_romance: {
    blurMultiplier: 1.18,
    saturationMultiplier: 1.16,
    orbOpacityScale: 1.24,
    label: 'Warm Romantic Bloom',
  },
  upbeat_punjabi: {
    blurMultiplier: 0.92,
    saturationMultiplier: 1.28,
    orbOpacityScale: 1.32,
    label: 'Vivid Kinetic Clarity',
  },
  sufi_acoustic: {
    blurMultiplier: 1.10,
    saturationMultiplier: 1.08,
    orbOpacityScale: 1.14,
    label: 'Golden Acoustic Silk',
  },
  lofi_dreamy: {
    blurMultiplier: 1.30,
    saturationMultiplier: 1.12,
    orbOpacityScale: 1.20,
    label: 'Velvet Lo-Fi Haze',
  },
  midnight_atmospheric: {
    blurMultiplier: 0.86,
    saturationMultiplier: 1.04,
    orbOpacityScale: 1.08,
    label: 'Deep Nocturnal Focus',
  },
};

export interface AlbumArtBackdropStyle {
  primary: string;
  secondary: string;
  accent: string;
  accentSafe: string;
  accentSoft: string;
  accentBorder: string;
  glow: string;
  accentInk: string;
  themeMetaColor: string;
  darkMuted: string;
  luminance: number; // 0.0 (dark) to 1.0 (bright)
  saturation: number; // 0.0 (monochrome) to 1.0 (vivid)
  blurIntensityPx: number; // e.g. 24px - 72px
  blurIntensityCss: string; // e.g. "46px"
  saturationPercent: number; // e.g. 180
  saturationCss: string; // e.g. "180%"
  orbOpacityScale: number;
  backdropGradient: string;
  cssVariables: Record<string, string>;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Converts a hex string (#rrggbb) to { r, g, b }.
 */
export function hexToRgb(hex: string): RgbColor | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return null;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex({ r, g, b }: RgbColor): string {
  return `#${((1 << 24) + (clampByte(r) << 16) + (clampByte(g) << 8) + clampByte(b)).toString(16).slice(1)}`;
}

/**
 * Computes WCAG 2.1 relative luminance for an RGB color (0.0 to 1.0).
 */
export function computeRelativeLuminance(r: number, g: number, b: number): number {
  const linearize = (v: number) => {
    const s = Math.max(0, Math.min(1, v / 255));
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * Computes WCAG contrast ratio between two relative luminances (1.0 to 21.0).
 */
export function computeContrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return { h: h / 6, s, l };
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  if (s === 0) {
    const v = clampByte(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    g: clampByte(hue2rgb(p, q, h) * 255),
    b: clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

/**
 * Refines an extracted album art color for Dark Liquid Glass Minimalism:
 * - Softens garish neon saturation into a refined, intimate luxury tone
 * - Automatically darkens overly light extracted colors so they stay calm and legible
 * - Automatically lifts overly dark extracted colors so they achieve WCAG AA (>= 4.5:1)
 *   contrast against the near-black #050506 canvas
 * - Computes an accessible ink color (#050506 or #f5f5f7) when text sits on top of the accent
 */
export function ensureContrastSafeAccent(hex: string): {
  accent: string;
  accentSoft: string;
  accentBorder: string;
  glow: string;
  accentInk: string;
  themeMetaColor: string;
} {
  const baseRgb = hexToRgb(hex) || { r: 216, g: 167, b: 167 };
  const hsl = rgbToHsl(baseRgb);

  // Tame extreme saturation so the UI stays quiet, low-saturation, and editorial
  let s = Math.min(0.62, Math.max(hsl.s > 0.05 ? 0.24 : 0.08, hsl.s * 0.78));
  let l = hsl.l;

  // Darken overly light colors automatically
  if (l > 0.68) {
    l = 0.62;
  }
  // Lift overly dark colors so they read clearly on #050506
  if (l < 0.44) {
    l = 0.54;
  }

  let candidate = hslToRgb(hsl.h, s, l);
  const darkBaseLum = computeRelativeLuminance(5, 5, 6); // #050506

  // Guarantee WCAG AA contrast >= 4.5:1 against near-black #050506
  let safetySteps = 0;
  while (
    computeContrastRatio(computeRelativeLuminance(candidate.r, candidate.g, candidate.b), darkBaseLum) < 4.5 &&
    l < 0.78 &&
    safetySteps < 12
  ) {
    l = Math.min(0.78, l + 0.03);
    candidate = hslToRgb(hsl.h, s, l);
    safetySteps++;
  }

  // Prevent excessively bright near-white glare on dark UI
  while (
    computeRelativeLuminance(candidate.r, candidate.g, candidate.b) > 0.58 &&
    l > 0.42 &&
    safetySteps < 20
  ) {
    l = Math.max(0.42, l - 0.03);
    candidate = hslToRgb(hsl.h, s, l);
    safetySteps++;
  }

  const finalLum = computeRelativeLuminance(candidate.r, candidate.g, candidate.b);
  const darkInkContrast = computeContrastRatio(finalLum, darkBaseLum);
  const lightInkContrast = computeContrastRatio(finalLum, computeRelativeLuminance(245, 245, 247));
  const accentInk = darkInkContrast >= lightInkContrast ? '#050506' : '#f5f5f7';

  // Deep tinted meta theme-color for mobile Safari/Chrome chrome bar
  const metaRgb: RgbColor = {
    r: clampByte(5 + candidate.r * 0.09),
    g: clampByte(5 + candidate.g * 0.09),
    b: clampByte(6 + candidate.b * 0.09),
  };

  return {
    accent: rgbToHex(candidate),
    accentSoft: `rgba(${candidate.r}, ${candidate.g}, ${candidate.b}, 0.22)`,
    accentBorder: `rgba(${candidate.r}, ${candidate.g}, ${candidate.b}, 0.36)`,
    glow: `rgba(${candidate.r}, ${candidate.g}, ${candidate.b}, 0.28)`,
    accentInk,
    themeMetaColor: rgbToHex(metaRgb),
  };
}

/**
 * Parses RGB to perceptual luminance and HSV saturation.
 */
function getPerceptualMetrics(r: number, g: number, b: number): { luminance: number; saturation: number } {
  const normR = r / 255;
  const normG = g / 255;
  const normB = b / 255;

  const max = Math.max(normR, normG, normB);
  const min = Math.min(normR, normG, normB);
  const delta = max - min;

  const luminance = 0.2126 * normR + 0.7152 * normG + 0.0722 * normB;
  const saturation = max === 0 ? 0 : delta / max;

  return { luminance, saturation };
}

function buildStyleObject(params: {
  primary: string;
  secondary: string;
  accent: string;
  darkMuted: string;
  luminance: number;
  saturation: number;
  blurIntensityPx: number;
  saturationPercent: number;
  orbOpacityScale?: number;
  backdropGradient: string;
}): AlbumArtBackdropStyle {
  const safe = ensureContrastSafeAccent(params.primary);
  const blurCss = `${params.blurIntensityPx}px`;
  const satCss = `${params.saturationPercent}%`;

  return {
    primary: params.primary,
    secondary: params.secondary,
    accent: params.accent,
    accentSafe: safe.accent,
    accentSoft: safe.accentSoft,
    accentBorder: safe.accentBorder,
    glow: safe.glow,
    accentInk: safe.accentInk,
    themeMetaColor: safe.themeMetaColor,
    darkMuted: params.darkMuted,
    luminance: params.luminance,
    saturation: params.saturation,
    blurIntensityPx: params.blurIntensityPx,
    blurIntensityCss: blurCss,
    saturationPercent: params.saturationPercent,
    saturationCss: satCss,
    orbOpacityScale: params.orbOpacityScale ?? 1,
    backdropGradient: params.backdropGradient,
    cssVariables: {
      '--album-primary': params.primary,
      '--album-secondary': params.secondary,
      '--album-accent': params.accent,
      '--album-backdrop-blur': blurCss,
      '--album-blur-saturate': satCss,
      '--accent': safe.accent,
      '--accent-soft': safe.accentSoft,
      '--accent-border': safe.accentBorder,
      '--glow': safe.glow,
      '--accent-ink': safe.accentInk,
    },
  };
}

/**
 * Default warm nocturnal rose-gold palette when artwork has no image URL.
 */
const DEFAULT_SUNSET_PALETTE: AlbumArtBackdropStyle = buildStyleObject({
  primary: '#c97b84',
  secondary: '#6f5c8a',
  accent: '#d6a488',
  darkMuted: '#09070b',
  luminance: 0.44,
  saturation: 0.46,
  blurIntensityPx: 48,
  saturationPercent: 155,
  backdropGradient: `
    radial-gradient(circle at 46% 24%, rgba(201, 123, 132, 0.24) 0%, rgba(111, 92, 138, 0.14) 44%, transparent 78%),
    radial-gradient(circle at 78% 76%, rgba(214, 164, 136, 0.14) 0%, transparent 56%),
    radial-gradient(circle at 50% 50%, #0a090d 0%, #050506 100%)
  `,
});

/**
 * Computes dynamic blur intensity from luminance and saturation.
 */
export function calculateBlurIntensity(luminance: number, saturation: number): {
  blurPx: number;
  blurCss: string;
  saturateVal: number;
  saturateCss: string;
} {
  const satBonus = saturation * 22;
  const lumBonus = luminance * 12;

  let target = 32 + satBonus + lumBonus;
  if (luminance < 0.25) {
    target = Math.max(22, target - 8);
  }

  const blurPx = Math.round(Math.min(64, Math.max(22, target)));
  const saturateVal = Math.round(140 + saturation * 70);

  return {
    blurPx,
    blurCss: `${blurPx}px`,
    saturateVal,
    saturateCss: `${saturateVal}%`,
  };
}

/**
 * Modulates a computed album-art backdrop's blur radius, saturation intensity,
 * and ambient orb prominence based on the current track's derived mood when
 * Ambient Atmosphere is enabled.
 */
export function applyAmbientAtmosphereModulation(
  base: AlbumArtBackdropStyle,
  trackMood: TrackMoodCategory,
  enabled: boolean
): AlbumArtBackdropStyle {
  if (!enabled) {
    const calmBlurPx = 26;
    const calmSatVal = 120;
    const blurCss = `${calmBlurPx}px`;
    const saturateCss = `${calmSatVal}%`;
    return {
      ...base,
      blurIntensityPx: calmBlurPx,
      blurIntensityCss: blurCss,
      saturationPercent: calmSatVal,
      saturationCss: saturateCss,
      orbOpacityScale: 0.52,
      cssVariables: {
        ...base.cssVariables,
        '--album-backdrop-blur': blurCss,
        '--album-blur-saturate': saturateCss,
      },
    };
  }

  const profile = MOOD_ATMOSPHERE_MODULATION[trackMood] || MOOD_ATMOSPHERE_MODULATION.bollywood_romance;
  const modulatedBlurPx = Math.round(Math.min(72, Math.max(20, base.blurIntensityPx * profile.blurMultiplier)));
  const baseSat = base.saturationPercent || parseInt(base.saturationCss, 10) || 175;
  const modulatedSatVal = Math.round(Math.min(240, Math.max(125, baseSat * profile.saturationMultiplier)));
  const blurCss = `${modulatedBlurPx}px`;
  const saturateCss = `${modulatedSatVal}%`;

  return {
    ...base,
    blurIntensityPx: modulatedBlurPx,
    blurIntensityCss: blurCss,
    saturationPercent: modulatedSatVal,
    saturationCss: saturateCss,
    orbOpacityScale: profile.orbOpacityScale,
    cssVariables: {
      ...base.cssVariables,
      '--album-backdrop-blur': blurCss,
      '--album-blur-saturate': saturateCss,
    },
  };
}

/**
 * Deterministic color palette derived from track metadata & mood keywords.
 * Guarantees instant zero-latency styling before canvas pixel extraction completes.
 */
export function deriveDeterministicPalette(track?: Partial<TrackMetadata> | null): AlbumArtBackdropStyle {
  if (!track || (!track.title && !track.artist)) {
    return DEFAULT_SUNSET_PALETTE;
  }

  if (!track.albumArtUrl || track.albumArtUrl.trim() === '') {
    return DEFAULT_SUNSET_PALETTE;
  }

  const tm = deriveTrackMood(track);

  let primaryHex = '#c97b84';
  let secondaryHex = '#7c6b96';
  let accentHex = '#d6a488';

  if (tm.id === 'bollywood_romance') {
    primaryHex = '#d47482';
    secondaryHex = '#c98a6b';
    accentHex = '#b8839c';
  } else if (tm.id === 'upbeat_punjabi') {
    primaryHex = '#c9779d';
    secondaryHex = '#8d6eb8';
    accentHex = '#d49d6a';
  } else if (tm.id === 'sufi_acoustic') {
    primaryHex = '#cfa166';
    secondaryHex = '#6c9c89';
    accentHex = '#b8946e';
  } else if (tm.id === 'lofi_dreamy') {
    primaryHex = '#9682c9';
    secondaryHex = '#6d8cb5';
    accentHex = '#b584a7';
  } else if (tm.id === 'midnight_atmospheric') {
    primaryHex = '#6e94c4';
    secondaryHex = '#5d8a87';
    accentHex = '#8389bf';
  }

  const rgb = hexToRgb(primaryHex) || { r: 201, g: 123, b: 132 };
  const { luminance, saturation } = getPerceptualMetrics(rgb.r, rgb.g, rgb.b);
  const { blurPx, saturateVal } = calculateBlurIntensity(luminance, saturation);

  const backdropGradient = `
    radial-gradient(circle at 46% 24%, ${primaryHex}34 0%, ${secondaryHex}20 42%, transparent 78%),
    radial-gradient(circle at 20% 76%, ${secondaryHex}22 0%, transparent 55%),
    radial-gradient(circle at 80% 78%, ${primaryHex}24 0%, transparent 58%),
    radial-gradient(circle at 50% 50%, #0a090d 0%, #050506 100%)
  `;

  return buildStyleObject({
    primary: primaryHex,
    secondary: secondaryHex,
    accent: accentHex,
    darkMuted: '#070709',
    luminance,
    saturation,
    blurIntensityPx: blurPx,
    saturationPercent: saturateVal,
    backdropGradient,
  });
}

const paletteCache = new Map<string, AlbumArtBackdropStyle>();

/**
 * Extracts dominant and secondary colors from album art via an offscreen 20x20 canvas,
 * weighting vivid mid-tone pixels so black letterboxes or pure white highlights do not
 * wash out the extracted cover tone. Falls back cleanly on CORS or load errors.
 */
export function extractAlbumArtPaletteAsync(
  imageUrl: string,
  track?: Partial<TrackMetadata> | null
): Promise<AlbumArtBackdropStyle> {
  if (!imageUrl || imageUrl.trim() === '') {
    return Promise.resolve(DEFAULT_SUNSET_PALETTE);
  }

  if (paletteCache.has(imageUrl)) {
    return Promise.resolve(paletteCache.get(imageUrl)!);
  }

  return new Promise((resolve) => {
    const fallback = deriveDeterministicPalette(track);
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timeout = setTimeout(() => {
      resolve(fallback);
    }, 1800);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const size = 20;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let weightedR = 0;
        let weightedG = 0;
        let weightedB = 0;
        let totalWeight = 0;

        let secR = 0;
        let secG = 0;
        let secB = 0;
        let secWeight = 0;

        let avgR = 0;
        let avgG = 0;
        let avgB = 0;
        let pixelCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          avgR += r;
          avgG += g;
          avgB += b;
          pixelCount++;

          const { luminance, saturation } = getPerceptualMetrics(r, g, b);
          // Favor expressive cover tones over pure black borders or blown-out white
          const lumWeight = 1 - Math.abs(luminance - 0.48) * 1.45;
          const weight = Math.max(0.08, (0.35 + saturation * 2.1) * Math.max(0.15, lumWeight));

          if (i < data.length / 2) {
            weightedR += r * weight;
            weightedG += g * weight;
            weightedB += b * weight;
            totalWeight += weight;
          } else {
            secR += r * weight;
            secG += g * weight;
            secB += b * weight;
            secWeight += weight;
          }
        }

        if (pixelCount === 0 || totalWeight === 0) {
          resolve(fallback);
          return;
        }

        const pR = clampByte(weightedR / totalWeight);
        const pG = clampByte(weightedG / totalWeight);
        const pB = clampByte(weightedB / totalWeight);

        const sR = secWeight > 0 ? clampByte(secR / secWeight) : pR;
        const sG = secWeight > 0 ? clampByte(secG / secWeight) : pG;
        const sB = secWeight > 0 ? clampByte(secB / secWeight) : pB;

        const { luminance, saturation } = getPerceptualMetrics(
          avgR / pixelCount,
          avgG / pixelCount,
          avgB / pixelCount
        );
        const { blurPx, saturateVal } = calculateBlurIntensity(luminance, saturation);

        const primaryHex = rgbToHex({ r: pR, g: pG, b: pB });
        const secondaryHex = rgbToHex({ r: sR, g: sG, b: sB });
        const safe = ensureContrastSafeAccent(primaryHex);

        const backdropGradient = `
          radial-gradient(circle at 46% 24%, rgba(${pR}, ${pG}, ${pB}, 0.28) 0%, rgba(${sR}, ${sG}, ${sB}, 0.16) 44%, transparent 78%),
          radial-gradient(circle at 20% 76%, rgba(${sR}, ${sG}, ${sB}, 0.20) 0%, transparent 56%),
          radial-gradient(circle at 80% 80%, rgba(${pR}, ${pG}, ${pB}, 0.22) 0%, transparent 60%),
          radial-gradient(circle at 50% 50%, #0a090d 0%, #050506 100%)
        `;

        const result = buildStyleObject({
          primary: primaryHex,
          secondary: secondaryHex,
          accent: safe.accent,
          darkMuted: '#070709',
          luminance,
          saturation,
          blurIntensityPx: blurPx,
          saturationPercent: saturateVal,
          backdropGradient,
        });

        paletteCache.set(imageUrl, result);
        resolve(result);
      } catch {
        resolve(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(fallback);
    };

    img.src = imageUrl;
  });
}
