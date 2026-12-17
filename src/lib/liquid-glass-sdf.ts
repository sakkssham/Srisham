/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Signed-distance-field (SDF) refraction map generator for the Apple-style
 * Liquid Glass bottom tab bar.
 *
 * For each pixel inside a rounded rectangle, pixels within `bezelWidth` of the
 * perimeter receive an outward-pointing displacement vector whose magnitude
 * follows `(1 - t)^2.2`, where `t = distanceFromEdge / bezelWidth`.
 *
 * The center of the capsule remains neutral gray (128, 128, 128), keeping text
 * and icons sharp while the curved edge refracts content passing underneath.
 */

export interface SdfDisplacementPixel {
  r: number;
  g: number;
  b: number;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

export function computeRoundedRectSdfDisplacement(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  bezelWidth: number
): SdfDisplacementPixel {
  if (width <= 0 || height <= 0 || bezelWidth <= 0) {
    return { r: 128, g: 128, b: 128 };
  }

  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const hx = width / 2;
  const hy = height / 2;
  const bx = hx - r;
  const by = hy - r;

  const px = x + 0.5 - hx;
  const py = y + 0.5 - hy;

  const ax = Math.abs(px);
  const ay = Math.abs(py);
  const qx = ax - bx;
  const qy = ay - by;

  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  const outsideDist = Math.hypot(outX, outY);
  const insideDist = Math.min(Math.max(qx, qy), 0);
  const signedDist = outsideDist + insideDist - r;

  // Outside shape or inside flat interior -> neutral (no displacement)
  const distFromEdge = -signedDist;
  if (distFromEdge <= 0 || distFromEdge >= bezelWidth) {
    return { r: 128, g: 128, b: 128 };
  }

  const t = distFromEdge / bezelWidth;
  const magnitude = Math.pow(1 - t, 2.2);

  // Outward unit normal of the rounded rectangle SDF
  let nx = 0;
  let ny = 0;
  const sx = px < 0 ? -1 : 1;
  const sy = py < 0 ? -1 : 1;

  if (qx > 0 || qy > 0) {
    const len = Math.hypot(outX, outY) || 1;
    nx = (outX / len) * sx;
    ny = (outY / len) * sy;
  } else if (qx > qy) {
    nx = sx;
    ny = 0;
  } else {
    nx = 0;
    ny = sy;
  }

  return {
    r: clampByte(128 - nx * magnitude * 127),
    g: clampByte(128 - ny * magnitude * 127),
    b: 128,
  };
}

/**
 * Generates a PNG data URL encoding the SDF displacement map for an exact
 * `(width, height)` capsule. Returns `null` when canvas is unavailable (SSR/test).
 */
export function generateDisplacementMapDataUrl(
  width: number,
  height: number,
  radius: number,
  bezelWidth: number
): string | null {
  if (typeof document === 'undefined') return null;
  const w = Math.max(4, Math.round(width));
  const h = Math.max(4, Math.round(height));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imageData = ctx.createImageData(w, h);
  const data = imageData.data;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x++) {
      const { r, g, b } = computeRoundedRectSdfDisplacement(
        x,
        y,
        w,
        h,
        radius,
        bezelWidth
      );
      const idx = rowOffset + x * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface SvgBackdropDetectOptions {
  userAgent?: string;
  cssSupports?: (property: string, value: string) => boolean;
  prefersReducedMotion?: boolean;
  prefersReducedTransparency?: boolean;
  perfTier?: string | null;
}

/**
 * Detects whether the current browser reliably supports SVG `url(#...)` inside
 * `backdrop-filter` (Chromium desktop & Android Chrome) and whether optical
 * refraction should be enabled (disabled for Safari/iOS, Firefox, reduced motion,
 * reduced transparency, or low-end performance tier).
 */
export function detectSvgBackdropFilterSupport(
  options: SvgBackdropDetectOptions = {}
): boolean {
  const prefersReducedMotion =
    options.prefersReducedMotion ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  if (prefersReducedMotion) return false;

  const prefersReducedTransparency =
    options.prefersReducedTransparency ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches);

  if (prefersReducedTransparency) return false;

  const perfTier =
    options.perfTier ??
    (typeof document !== 'undefined'
      ? document.documentElement.dataset.perfTier || null
      : null);

  if (perfTier === 'reduced') return false;

  const ua =
    options.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  // Exclude Safari (desktop & iOS), Firefox, and iOS WebKit browsers (CriOS/FxiOS)
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isIosWebKit = /iP(hone|ad|od)|CriOS|EdgiOS/i.test(ua);
  const isChromium = /Chrome|Chromium|Edg|OPR|Brave|SamsungBrowser/i.test(ua);
  if (!isChromium || isFirefox || isIosWebKit) {
    return false;
  }

  const supportsFn =
    options.cssSupports ??
    (typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
      ? (p: string, v: string) => CSS.supports(p, v)
      : () => false);

  return supportsFn('backdrop-filter', 'url(#lg-test)');
}
