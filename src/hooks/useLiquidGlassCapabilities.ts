/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';

/**
 * Detects browser Liquid Glass capabilities and assigns a performance tier
 * ('high' | 'medium' | 'reduced') based on deviceMemory, hardwareConcurrency,
 * reduced-motion/transparency preferences, battery saver, hidden tab pause,
 * and a lightweight 1.6s FPS probe.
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

    const deviceMemory = (navigator as any).deviceMemory as number | undefined;
    const hardwareConcurrency = navigator.hardwareConcurrency || 4;
    const isLowSpecDevice =
      (typeof deviceMemory === 'number' && deviceMemory <= 3) || hardwareConcurrency <= 4;

    if (prefersReducedMotion || prefersReducedTransparency) {
      root.setAttribute('data-perf-tier', 'reduced');
    } else if (isLowSpecDevice) {
      root.setAttribute('data-perf-tier', 'medium');
    } else {
      root.setAttribute('data-perf-tier', 'high');
    }

    const supportsSvgBackdrop =
      !isAppleWebKit &&
      !isFirefox &&
      !prefersReducedMotion &&
      !prefersReducedTransparency &&
      !isLowSpecDevice &&
      typeof CSS !== 'undefined' &&
      CSS.supports('backdrop-filter', 'url(#liquid-glass-edge) blur(12px)');

    root.setAttribute('data-glass-refract', supportsSvgBackdrop ? 'true' : 'false');

    // Pause non-essential CSS animations when tab is backgrounded
    const handleVisibility = () => {
      root.setAttribute('data-tab-hidden', document.hidden ? 'true' : 'false');
    };
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);

    // Battery saver awareness (when Battery API is available on Android Chrome)
    if (typeof (navigator as any).getBattery === 'function') {
      (navigator as any)
        .getBattery()
        .then((battery: { level: number; charging: boolean }) => {
          if (!battery.charging && battery.level <= 0.2) {
            root.setAttribute('data-perf-tier', 'reduced');
            root.setAttribute('data-glass-refract', 'false');
          }
        })
        .catch(() => {});
    }

    // Lightweight one-shot 1.6s FPS probe to automatically protect 60fps on mid-range phones
    if (prefersReducedMotion) {
      return () => document.removeEventListener('visibilitychange', handleVisibility);
    }

    let frameCount = 0;
    let startTime = 0;
    let rafId = 0;
    let cancelled = false;

    const sampleFrame = (now: number) => {
      if (cancelled || document.hidden) return;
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
      if (!cancelled && !document.hidden) {
        rafId = requestAnimationFrame(sampleFrame);
      }
    }, 1200);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearTimeout(delayTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);
}
