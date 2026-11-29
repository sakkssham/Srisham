/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMoodTheme,
  getMoodCssVariables,
  MOOD_DEFINITIONS,
  LiquidGlassMood,
} from './mood-theme.js';

test('resolveMoodTheme returns serene preset when serene is requested', () => {
  const theme = resolveMoodTheme('serene');
  assert.equal(theme.id, 'serene');
  assert.equal(theme.name, 'Serene');
  assert.equal(theme.tag, 'SERENE WATERS');
  assert.match(theme.cardBg, /rgba\(56,\s*189,\s*248/);
  assert.match(theme.orbBg, /rgba\(56,\s*189,\s*248/);
  assert.equal(theme.accentColor, '#38bdf8');
});

test('resolveMoodTheme returns passion preset when passion is requested', () => {
  const theme = resolveMoodTheme('passion');
  assert.equal(theme.id, 'passion');
  assert.equal(theme.name, 'Passion');
  assert.equal(theme.tag, 'DEEP PASSION');
  assert.match(theme.cardBg, /rgba\(244,\s*63,\s*94/);
  assert.match(theme.orbBg, /rgba\(251,\s*113,\s*133/);
  assert.equal(theme.accentColor, '#f43f5e');
});

test('resolveMoodTheme returns cosmic preset when cosmic is requested', () => {
  const theme = resolveMoodTheme('cosmic');
  assert.equal(theme.id, 'cosmic');
  assert.equal(theme.name, 'Cosmic');
  assert.equal(theme.tag, 'COSMIC NEBULA');
  assert.match(theme.cardBg, /rgba\(168,\s*85,\s*247/);
  assert.match(theme.orbBg, /rgba\(192,\s*132,\s*252/);
  assert.equal(theme.accentColor, '#c084fc');
});

test('resolveMoodTheme returns sunset preset when sunset is requested', () => {
  const theme = resolveMoodTheme('sunset');
  assert.equal(theme.id, 'sunset');
  assert.equal(theme.name, 'Sunset Glow');
  assert.equal(theme.tag, 'SUNSET EMBER');
  assert.match(theme.cardBg, /rgba\(251,\s*146,\s*60/);
  assert.match(theme.orbBg, /rgba\(253,\s*186,\s*116/);
  assert.equal(theme.accentColor, '#fb923c');
});

test('resolveMoodTheme falls back to auto sync with track when auto is requested', () => {
  const theme = resolveMoodTheme('auto', {
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
  });
  assert.equal(theme.id, 'auto');
  assert.equal(theme.name, 'Auto Sync');
  assert.equal(theme.tag, 'BOLLYWOOD ROMANCE');
});

test('getMoodCssVariables returns valid CSS variable mapping for liquid glass system', () => {
  const theme = resolveMoodTheme('serene');
  const cssVars = getMoodCssVariables(theme) as any;

  assert.ok(cssVars['--liquid-glass-card-bg']);
  assert.ok(cssVars['--liquid-glass-orb-bg']);
  assert.ok(cssVars['--liquid-glass-pill-bg']);
  assert.equal(cssVars['--liquid-glass-accent'], '#38bdf8');
});
