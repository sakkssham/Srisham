/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure spring & gesture physics for the Liquid Glass bottom tab bar.
 * Runs inside a requestAnimationFrame loop and updates only transform
 * (translate3d + scale) so it stays locked at 60 fps on mid-range phones.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

export const PRESS_LIFT_SPRING: SpringConfig = {
  stiffness: 420,
  damping: 26,
};

export const DRAG_FOLLOW_SPRING: SpringConfig = {
  stiffness: 900,
  damping: 58,
};

export const RELEASE_SNAP_SPRING: SpringConfig = {
  stiffness: 360,
  damping: 27,
};

export interface SpringStepResult {
  value: number;
  velocity: number;
  settled: boolean;
}

/**
 * Semi-implicit Euler integration of a damped harmonic spring.
 * Clamps dt <= 0.032s so background tab pauses never cause numeric explosion.
 */
export function stepSpring(
  value: number,
  velocity: number,
  target: number,
  config: SpringConfig,
  dtSeconds: number,
  precision = 0.001
): SpringStepResult {
  const dt = Math.max(0.001, Math.min(dtSeconds, 0.032));
  const force = (target - value) * config.stiffness;
  const dampingForce = velocity * config.damping;
  const acceleration = force - dampingForce;

  const nextVelocity = velocity + acceleration * dt;
  const nextValue = value + nextVelocity * dt;

  const settled =
    Math.abs(target - nextValue) < precision && Math.abs(nextVelocity) < precision * 10;

  if (settled) {
    return { value: target, velocity: 0, settled: true };
  }

  return {
    value: nextValue,
    velocity: nextVelocity,
    settled: false,
  };
}

/**
 * Rubber-band clamping when the user drags the selection lens past the first
 * or last tab. Within [minX, maxX] it tracks 1:1; past either boundary it
 * compresses overshoot by `factor` (default 0.3).
 */
export function applyRubberBand(
  x: number,
  minX: number,
  maxX: number,
  factor = 0.3
): number {
  if (x < minX) {
    return minX - (minX - x) * factor;
  }
  if (x > maxX) {
    return maxX + (x - maxX) * factor;
  }
  return x;
}

/**
 * Computes subtle squash-and-stretch deformation for the liquid selection lens
 * proportional to horizontal drag velocity (px/s).
 * Capped at 0.2 horizontal stretch for tactile, physically grounded restraint.
 */
export function computeSquashStretch(velocityPxPerSec: number): {
  scaleX: number;
  scaleY: number;
} {
  const stretch = Math.min(Math.abs(velocityPxPerSec) / 2600, 0.2);
  return {
    scaleX: 1 + stretch,
    scaleY: 1 - 0.55 * stretch,
  };
}

/**
 * Projects landing position using release velocity (`x + vx * 0.12`) and
 * snaps to the nearest valid tab index in `[0, tabCount - 1]`.
 */
export function projectTabLandingIndex(
  x: number,
  velocityPxPerSec: number,
  tabWidth: number,
  tabCount: number
): number {
  if (tabCount <= 1 || tabWidth <= 0) return 0;
  const projectedX = x + velocityPxPerSec * 0.12;
  const rawIndex = Math.round(projectedX / tabWidth);
  return Math.max(0, Math.min(tabCount - 1, rawIndex));
}
