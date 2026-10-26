/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_SESSION_STATE,
  resolveController,
  canMutatePlayback,
  applyPlaybackMutation,
  updateChoice,
  DEFAULT_TEST_TRACK,
} from './session-state.js';

test('resolveController only activates when BOTH choose the exact same person', () => {
  // Both null
  assert.equal(resolveController(null, null), null);

  // One chosen, one null
  assert.equal(resolveController('SAKSHAM', null), null);
  assert.equal(resolveController(null, 'HER'), null);

  // Disagreement
  assert.equal(resolveController('SAKSHAM', 'HER'), null);
  assert.equal(resolveController('HER', 'SAKSHAM'), null);

  // Agreement
  assert.equal(resolveController('SAKSHAM', 'SAKSHAM'), 'SAKSHAM');
  assert.equal(resolveController('HER', 'HER'), 'HER');
});

test('Both SAKSHAM and HER are authorized to mutate playback smoothly', () => {
  let state = {
    ...INITIAL_SESSION_STATE,
  };

  // HER sends a play mutation
  const resHer = applyPlaybackMutation(
    state,
    { type: 'play', positionMs: 5000 },
    'HER',
    1000
  );
  assert.equal(resHer.success, true);
  assert.equal(resHer.newState.playing, true);

  // SAKSHAM sends pause mutation
  const resSaksham = applyPlaybackMutation(
    resHer.newState,
    { type: 'pause', positionMs: 12000 },
    'SAKSHAM',
    2000
  );
  assert.equal(resSaksham.success, true);
  assert.equal(resSaksham.newState.playing, false);
  assert.equal(resSaksham.newState.positionMs, 12000);
});

test('updateChoice transitions agreement correctly', () => {
  let state = INITIAL_SESSION_STATE;
  const now = 1000;

  // Step 1: Saksham chooses SAKSHAM
  state = updateChoice(state, 'SAKSHAM', 'SAKSHAM', now);
  assert.equal(state.choice.SAKSHAM, 'SAKSHAM');
  assert.equal(state.choice.HER, null);
  assert.equal(state.controller, null); // No agreement yet

  // Step 2: HER chooses HER (disagreement)
  state = updateChoice(state, 'HER', 'HER', now + 100);
  assert.equal(state.controller, null); // Disagreement!

  // Step 3: HER switches choice to SAKSHAM (agreement!)
  state = updateChoice(state, 'HER', 'SAKSHAM', now + 200);
  assert.equal(state.controller, 'SAKSHAM');
  assert.equal(canMutatePlayback(state.controller, 'SAKSHAM'), true);
  assert.equal(canMutatePlayback(state.controller, 'HER'), true);
});

test('Cooperative shared DJ mode allows both partners to mutate playback when no sole controller is locked', () => {
  const state = {
    ...INITIAL_SESSION_STATE,
    controller: null,
  };
  const resSaksham = applyPlaybackMutation(state, { type: 'play', positionMs: 1000 }, 'SAKSHAM', 1000);
  assert.equal(resSaksham.success, true);
  const resHer = applyPlaybackMutation(state, { type: 'play', positionMs: 1000 }, 'HER', 1000);
  assert.equal(resHer.success, true);
});
