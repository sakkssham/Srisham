/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepSpring,
  applyRubberBand,
  computeSquashStretch,
  projectTabLandingIndex,
  PRESS_LIFT_SPRING,
  DRAG_FOLLOW_SPRING,
  RELEASE_SNAP_SPRING,
} from './tab-bar-physics.js';
import {
  computeRoundedRectSdfDisplacement,
  detectSvgBackdropFilterSupport,
} from './liquid-glass-sdf.js';

test('projectTabLandingIndex snaps to nearest tab and respects release velocity', () => {
  // Static release near tab 1 (width 100)
  assert.equal(projectTabLandingIndex(95, 0, 100, 5), 1);

  // Fast rightward flick from tab 1 projects forward to tab 2
  assert.equal(projectTabLandingIndex(100, 900, 100, 5), 2);

  // Fast leftward flick from tab 3 projects back to tab 2
  assert.equal(projectTabLandingIndex(300, -900, 100, 5), 2);

  // Clamps to bounds [0, tabCount - 1]
  assert.equal(projectTabLandingIndex(-50, -2000, 100, 5), 0);
  assert.equal(projectTabLandingIndex(450, 2000, 100, 5), 4);

  // Degenerate inputs safely return 0
  assert.equal(projectTabLandingIndex(200, 500, 100, 1), 0);
  assert.equal(projectTabLandingIndex(200, 500, 0, 5), 0);
});

test('applyRubberBand tracks 1:1 inside bounds and compresses overshoot by 0.3', () => {
  assert.equal(applyRubberBand(50, 0, 400), 50);
  assert.equal(applyRubberBand(0, 0, 400), 0);
  assert.equal(applyRubberBand(400, 0, 400), 400);

  // Overshoot below minX
  assert.ok(Math.abs(applyRubberBand(-100, 0, 400) - -30) < 1e-9);

  // Overshoot above maxX
  assert.ok(Math.abs(applyRubberBand(500, 0, 400) - 430) < 1e-9);
});

test('computeSquashStretch stays identity at rest and caps stretch at 0.2', () => {
  const rest = computeSquashStretch(0);
  assert.equal(rest.scaleX, 1);
  assert.equal(rest.scaleY, 1);

  const moderate = computeSquashStretch(260);
  assert.ok(moderate.scaleX > 1 && moderate.scaleX < 1.2);
  assert.ok(moderate.scaleY < 1 && moderate.scaleY > 0.89);

  const cappedPos = computeSquashStretch(10000);
  assert.ok(Math.abs(cappedPos.scaleX - 1.2) < 1e-9);
  assert.ok(Math.abs(cappedPos.scaleY - (1 - 0.55 * 0.2)) < 1e-9);

  // Symmetric for negative velocity
  const cappedNeg = computeSquashStretch(-10000);
  assert.equal(cappedNeg.scaleX, cappedPos.scaleX);
  assert.equal(cappedNeg.scaleY, cappedPos.scaleY);
});

test('stepSpring converges smoothly across all spring presets', () => {
  for (const preset of [PRESS_LIFT_SPRING, DRAG_FOLLOW_SPRING, RELEASE_SNAP_SPRING]) {
    let value = 0;
    let velocity = 0;
    let settled = false;

    for (let i = 0; i < 240; i++) {
      const next = stepSpring(value, velocity, 100, preset, 1 / 60, 0.01);
      value = next.value;
      velocity = next.velocity;
      settled = next.settled;
      if (settled) break;
    }

    assert.equal(settled, true);
    assert.equal(value, 100);
    assert.equal(velocity, 0);
  }
});

test('computeRoundedRectSdfDisplacement keeps center neutral and refracts bezel smoothly', () => {
  const width = 200;
  const height = 68;
  const radius = 34;
  const bezel = 16;

  // Center pixel is completely neutral (sharp text & icons)
  const center = computeRoundedRectSdfDisplacement(100, 34, width, height, radius, bezel);
  assert.deepEqual(center, { r: 128, g: 128, b: 128 });

  // Outside rounded corner pixel is neutral
  const outsideCorner = computeRoundedRectSdfDisplacement(0, 0, width, height, radius, bezel);
  assert.deepEqual(outsideCorner, { r: 128, g: 128, b: 128 });

  // Top edge bezel displaces vertically (g > 128 because outward normal points up, ny = -1)
  const topEdge = computeRoundedRectSdfDisplacement(100, 2, width, height, radius, bezel);
  const topInner = computeRoundedRectSdfDisplacement(100, 10, width, height, radius, bezel);
  assert.equal(topEdge.r, 128);
  assert.ok(topEdge.g > 128);
  assert.ok(topEdge.g > topInner.g, 'displacement should decay smoothly inward');

  // Bottom edge bezel mirrors top edge (g < 128)
  const bottomEdge = computeRoundedRectSdfDisplacement(100, height - 3, width, height, radius, bezel);
  assert.equal(bottomEdge.r, 128);
  assert.ok(bottomEdge.g < 128);

  // Left & right cap bezels displace horizontally in opposite directions
  const leftEdge = computeRoundedRectSdfDisplacement(2, 34, width, height, radius, bezel);
  const rightEdge = computeRoundedRectSdfDisplacement(width - 3, 34, width, height, radius, bezel);
  assert.ok(leftEdge.r > 128);
  assert.ok(rightEdge.r < 128);
});

test('detectSvgBackdropFilterSupport enables refraction only on eligible Chromium browsers', () => {
  const supportsYes = () => true;
  const supportsNo = () => false;

  const chromeAndroidUa =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
  const safariIosUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const chromeIosUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1';
  const firefoxUa =
    'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0';

  // Eligible Android Chrome
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeAndroidUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    true
  );

  // Safari iOS -> frosted fallback
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: safariIosUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    false
  );

  // Chrome on iOS (WebKit) -> frosted fallback
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeIosUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    false
  );

  // Firefox -> frosted fallback
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: firefoxUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    false
  );

  // Reduced motion, reduced transparency, low-end perf tier, or missing CSS.supports -> fallback
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeAndroidUa,
      cssSupports: supportsYes,
      prefersReducedMotion: true,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    false
  );
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeAndroidUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: true,
      perfTier: 'full',
    }),
    false
  );
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeAndroidUa,
      cssSupports: supportsYes,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'reduced',
    }),
    false
  );
  assert.equal(
    detectSvgBackdropFilterSupport({
      userAgent: chromeAndroidUa,
      cssSupports: supportsNo,
      prefersReducedMotion: false,
      prefersReducedTransparency: false,
      perfTier: 'full',
    }),
    false
  );
});
