import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUiScaleToDocument,
  clampUiScale,
  getClosestPresetId,
  getDefaultUiScale,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
} from './ui-scale.js';

test('clampUiScale bounds extreme or invalid values cleanly', () => {
  assert.equal(clampUiScale(0.4), UI_SCALE_MIN);
  assert.equal(clampUiScale(1.8), UI_SCALE_MAX);
  assert.equal(clampUiScale(Number.NaN), 1);
  assert.equal(clampUiScale(0.924), 0.92);
});

test('getDefaultUiScale adapts to iPhone 6, iPhone 15, and desktop sizes', () => {
  // iPhone 6 / SE (375x667)
  assert.equal(getDefaultUiScale(375, 667), 0.88);
  // iPhone 15 (393x852)
  assert.equal(getDefaultUiScale(393, 852), 0.94);
  // Desktop (1280x800)
  assert.equal(getDefaultUiScale(1280, 800), 1.0);
});

test('getClosestPresetId maps continuous scale to nearest preset', () => {
  assert.equal(getClosestPresetId(0.84), 'compact');
  assert.equal(getClosestPresetId(0.92), 'snug');
  assert.equal(getClosestPresetId(0.99), 'standard');
  assert.equal(getClosestPresetId(1.09), 'large');
});

test('applyUiScaleToDocument is SSR-safe when document is absent', () => {
  assert.equal(applyUiScaleToDocument(0.9), 0.9);
});
