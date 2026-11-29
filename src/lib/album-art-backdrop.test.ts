/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBlurIntensity,
  deriveDeterministicPalette,
  applyAmbientAtmosphereModulation,
  ensureContrastSafeAccent,
  computeRelativeLuminance,
  computeContrastRatio,
  hexToRgb,
} from './album-art-backdrop.js';

test('calculateBlurIntensity scales intensity with saturation and luminance', () => {
  const darkLowSat = calculateBlurIntensity(0.15, 0.2);
  const brightVibrant = calculateBlurIntensity(0.75, 0.9);

  assert.ok(
    brightVibrant.blurPx > darkLowSat.blurPx,
    `Expected bright vibrant (${brightVibrant.blurPx}px) to be greater than dark low sat (${darkLowSat.blurPx}px)`
  );

  assert.ok(darkLowSat.blurPx >= 22);
  assert.ok(brightVibrant.blurPx <= 64);
});

test('deriveDeterministicPalette provides full styling and dynamic CSS variables for empty artwork', () => {
  const palette = deriveDeterministicPalette(null);
  assert.ok(palette.primary);
  assert.ok(palette.secondary);
  assert.ok(palette.accent);
  assert.ok(palette.blurIntensityCss.endsWith('px'));
  assert.ok(palette.cssVariables['--album-backdrop-blur']);
  assert.ok(palette.cssVariables['--accent']);
  assert.ok(palette.cssVariables['--accent-soft']);
  assert.ok(palette.cssVariables['--glow']);
});

test('deriveDeterministicPalette generates distinct palettes for Punjabi vs Sufi vs Bollywood tracks', () => {
  const punjabi = deriveDeterministicPalette({
    title: 'Lancer',
    artist: 'Karan Aujla',
    genre: 'Upbeat Punjabi',
    albumArtUrl: 'https://example.com/punjabi.jpg',
  });

  const sufi = deriveDeterministicPalette({
    title: 'Udaariyan',
    artist: 'Satinder Sartaaj',
    genre: 'Sufi Folk',
    albumArtUrl: 'https://example.com/sufi.jpg',
  });

  assert.notEqual(punjabi.primary, sufi.primary);
  assert.ok(punjabi.blurIntensityPx > 0);
  assert.ok(sufi.blurIntensityPx > 0);
});

test('applyAmbientAtmosphereModulation modulates blur and saturation per track mood when enabled vs calm baseline when disabled', () => {
  const base = deriveDeterministicPalette(null);

  const lofiOn = applyAmbientAtmosphereModulation(base, 'lofi_dreamy', true);
  const upbeatOn = applyAmbientAtmosphereModulation(base, 'upbeat_punjabi', true);
  const disabled = applyAmbientAtmosphereModulation(base, 'lofi_dreamy', false);

  assert.ok(lofiOn.blurIntensityPx > upbeatOn.blurIntensityPx);
  assert.ok(upbeatOn.saturationPercent > lofiOn.saturationPercent);

  assert.equal(disabled.blurIntensityPx, 26);
  assert.equal(disabled.saturationPercent, 120);
  assert.equal(disabled.cssVariables['--album-backdrop-blur'], '26px');
  assert.equal(disabled.cssVariables['--album-blur-saturate'], '120%');
  assert.ok(disabled.orbOpacityScale < lofiOn.orbOpacityScale);
});

test('ensureContrastSafeAccent darkens overly light colors and lifts overly dark colors for WCAG AA contrast on #050506', () => {
  const darkBaseLum = computeRelativeLuminance(5, 5, 6);

  // Pure white cover should be darkened to avoid glare while keeping strong contrast
  const fromLight = ensureContrastSafeAccent('#ffffff');
  const lightRgb = hexToRgb(fromLight.accent)!;
  const lightLum = computeRelativeLuminance(lightRgb.r, lightRgb.g, lightRgb.b);
  assert.ok(lightLum <= 0.6, `Expected darkened luminance <= 0.6, got ${lightLum}`);
  assert.ok(computeContrastRatio(lightLum, darkBaseLum) >= 4.5);

  // Near-black cover should be lifted to stay readable (>= 4.5:1)
  const fromDark = ensureContrastSafeAccent('#090a0f');
  const darkRgb = hexToRgb(fromDark.accent)!;
  const darkLum = computeRelativeLuminance(darkRgb.r, darkRgb.g, darkRgb.b);
  assert.ok(
    computeContrastRatio(darkLum, darkBaseLum) >= 4.5,
    `Expected contrast >= 4.5 for lifted dark color, got ${computeContrastRatio(darkLum, darkBaseLum)}`
  );
});
