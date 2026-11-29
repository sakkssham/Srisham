/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';

/**
 * Detects whether the current browser reliably supports SVG filters inside backdrop-filter
 * (Chromium/Chrome/Edge/Android) vs WebKit/iOS Safari (which falls back to crisp frosted blur),
 * and monitors frame pacing so mid-range phones automatically reduce blur & drop displacement
 * if frame rate dips below ~45fps.
 */
export function useLiquidGlassCapabilities(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    const ua = navigator.userAgent || '';
    const isAppleWebKit =
      /iPad|iPhone|iPod/.test(ua) ||
      (ua.includes('Safari') && !ua.includes('Chrome') && !ua.includes('Chromium') && !ua.includes('Edg'));
    const isFirefox = ua.includes('Firefox');
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const prefersReducedTransparency = window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches;

    const supportsSvgBackdrop =
      !isAppleWebKit &&
      !isFirefox &&
      !prefersReducedMotion &&
      !prefersReducedTransparency &&
      typeof CSS !== 'undefined' &&
      CSS.supports('backdrop-filter', 'url(#liquid-glass-edge) blur(12px)');

    root.setAttribute('data-glass-refract', supportsSvgBackdrop ? 'true' : 'false');

    // Lightweight one-shot 1.6s FPS probe to automatically protect 60fps on low/mid-range phones
    if (prefersReducedMotion) return;

    let frameCount = 0;
    let startTime = 0;
    let rafId = 0;
    let cancelled = false;

    const sampleFrame = (now: number) => {
      if (cancelled) return;
      if (startTime === 0) {
        startTime = now;
      }
      frameCount++;
      const elapsed = now - startTime;

      if (elapsed >= 1600) {
        const fps = (frameCount * 1000) / Math.max(1, elapsed);
        if (fps < 44) {
          root.setAttribute('data-perf-tier', 'reduced');
          root.setAttribute('data-glass-refract', 'false');
        }
        return;
      }

      rafId = requestAnimationFrame(sampleFrame);
    };

    const delayTimer = window.setTimeout(() => {
      if (!cancelled) {
        rafId = requestAnimationFrame(sampleFrame);
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(delayTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);
}
