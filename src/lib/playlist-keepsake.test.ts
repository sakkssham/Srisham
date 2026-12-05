/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAdjacentTracks } from './playlist-nav.js';
import { buildKeepsakeFilename, formatKeepsakeTimestamp } from './canvas-keepsake.js';
import { ROMANTIC_55_PLAYLIST } from './romantic-playlist.js';
import { CURATED_MUSIC_LIBRARY } from './music-library.js';

test('resolveAdjacentTracks wraps cleanly at start and end of Romantic playlist', () => {
  const first = ROMANTIC_55_PLAYLIST[0];
  const last = ROMANTIC_55_PLAYLIST[ROMANTIC_55_PLAYLIST.length - 1];

  const aroundFirst = resolveAdjacentTracks(first.id);
  assert.equal(aroundFirst.prevTrack.id, last.id);
  assert.equal(aroundFirst.nextTrack.id, ROMANTIC_55_PLAYLIST[1].id);

  const aroundLast = resolveAdjacentTracks(last.id);
  assert.equal(aroundLast.prevTrack.id, ROMANTIC_55_PLAYLIST[ROMANTIC_55_PLAYLIST.length - 2].id);
  assert.equal(aroundLast.nextTrack.id, first.id);
});

test('resolveAdjacentTracks navigates within curated chill library when active', () => {
  const firstChill = CURATED_MUSIC_LIBRARY[0];
  const aroundChill = resolveAdjacentTracks(firstChill.id);
  assert.equal(aroundChill.nextTrack.id, CURATED_MUSIC_LIBRARY[1].id);
  assert.equal(aroundChill.prevTrack.id, CURATED_MUSIC_LIBRARY[CURATED_MUSIC_LIBRARY.length - 1].id);
});

test('buildKeepsakeFilename generates clean URL-safe PNG filename with date', () => {
  const fixedDate = new Date(2026, 11, 1, 9, 15);
  assert.equal(buildKeepsakeFilename('Sanam Re (Slowed)', fixedDate), 'srisham-sanam-re-slowed-20261201.png');
  assert.equal(buildKeepsakeFilename('   ', fixedDate), 'srisham-moment-20261201.png');
});

test('formatKeepsakeTimestamp produces non-empty human-readable date and time', () => {
  const formatted = formatKeepsakeTimestamp(new Date(2026, 11, 1, 9, 15));
  assert.ok(formatted.includes('·'));
  assert.ok(formatted.length > 8);
});
