/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/**
 * Physical Tilt-Reactive Liquid Glass (Gyroscope Glint):
 * - On iOS & Android phones, smoothly samples DeviceOrientation tilt (gamma/beta)
 *   relative to the user's natural holding posture and glides the specular light
 *   source (--glass-lx, --glass-ly, --glass-rim-angle) across every Liquid Glass surface.
 * - On iOS 13+, gracefully requests motion permission on the first user tap without
 *   interrupting playback or showing intrusive popups.
 * - On desktop without a gyroscope, subtly shifts the overhead glint with pointer movement.
 * - Automatically pauses when prefers-reduced-motion is active.
 */
export function useGyroscopeGlassGlint(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const root = document.documentElement;

    // Target and current damped light state
    let targetLx = 24;
    let targetLy = 16;
    let targetAngle = 135;

    let currentLx = 24;
    let currentLy = 16;
    let currentAngle = 135;

    let baselineBeta: number | null = null;
    let baselineGamma: number | null = null;
    let hasGyroData = false;
    let rafId = 0;
    let isRunning = false;

    const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

    const tick = () => {
      const lerp = 0.12;
      currentLx += (targetLx - currentLx) * lerp;
      currentLy += (targetLy - currentLy) * lerp;
      currentAngle += (targetAngle - currentAngle) * lerp;

      root.style.setProperty('--glass-lx', `${currentLx.toFixed(1)}%`);
      root.style.setProperty('--glass-ly', `${currentLy.toFixed(1)}%`);
      root.style.setProperty('--glass-rim-angle', `${currentAngle.toFixed(1)}deg`);

      const settled =
        Math.abs(targetLx - currentLx) < 0.08 &&
        Math.abs(targetLy - currentLy) < 0.08 &&
        Math.abs(targetAngle - currentAngle) < 0.08;

      if (settled) {
        isRunning = false;
        rafId = 0;
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (!isRunning) {
        isRunning = true;
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;

      // Capture natural holding angle on first reading, then gently recenter baseline over time
      if (baselineBeta === null || baselineGamma === null) {
        baselineBeta = e.beta;
        baselineGamma = e.gamma;
      } else {
        baselineBeta += (e.beta - baselineBeta) * 0.008;
        baselineGamma += (e.gamma - baselineGamma) * 0.008;
      }

      hasGyroData = true;
      const deltaGamma = clamp(e.gamma - baselineGamma, -35, 35) / 35; // -1..1 left/right
      const deltaBeta = clamp(e.beta - baselineBeta, -30, 30) / 30; // -1..1 up/down

      targetLx = clamp(28 + deltaGamma * 48, 6, 94);
      targetLy = clamp(18 + deltaBeta * 34, 4, 72);
      targetAngle = clamp(135 + deltaGamma * 34 + deltaBeta * 12, 95, 178);

      scheduleTick();
    };

    // Subtle desktop pointer fallback when no gyroscope is active
    const handlePointerMove = (e: PointerEvent) => {
      if (hasGyroData || e.pointerType !== 'mouse') return;
      const nx = e.clientX / Math.max(1, window.innerWidth); // 0..1
      const ny = e.clientY / Math.max(1, window.innerHeight); // 0..1

      targetLx = clamp(12 + nx * 76, 8, 92);
      targetLy = clamp(8 + ny * 52, 6, 68);
      targetAngle = clamp(112 + nx * 46, 102, 168);

      scheduleTick();
    };

    const attachOrientationListener = () => {
      window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
    };

    let permissionRequested = false;
    const maybeRequestIOSPermission = () => {
      if (permissionRequested) return;
      permissionRequested = true;

      const DevOrient = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission | undefined;
      if (DevOrient && typeof DevOrient.requestPermission === 'function') {
        DevOrient.requestPermission()
          .then((result) => {
            if (result === 'granted') {
              attachOrientationListener();
            }
          })
          .catch(() => {
            // Silently keep graceful static/pointer specular lighting
          });
      }
    };

    const DevOrient = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission | undefined;
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      // iOS 13+ Safari requires user gesture to unlock gyroscope
      window.addEventListener('pointerdown', maybeRequestIOSPermission, { passive: true, once: true });
    } else if ('DeviceOrientationEvent' in window) {
      // Android / Chrome attach directly
      attachOrientationListener();
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    return () => {
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
      window.removeEventListener('pointerdown', maybeRequestIOSPermission);
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);
}
