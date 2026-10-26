/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ClockSync,
  calculateTargetPosition,
  evaluateDriftAction,
} from './sync-clock.js';

test('ClockSync calculates RTT and picks the sample with smallest RTT', () => {
  const sync = new ClockSync(8);

  // Sample 1: high jitter (RTT = 100ms)
  // t0 = 1000, serverNow = 1040, t1 = 1100 -> rtt = 100, offset = 1040 - (1000 + 50) = -10
  sync.recordPong(1000, 1040, 1100);

  // Sample 2: low jitter (RTT = 20ms)
  // t0 = 2000, serverNow = 2015, t1 = 2020 -> rtt = 20, offset = 2015 - (2000 + 10) = 5
  sync.recordPong(2000, 2015, 2020);

  // Sample 3: medium jitter (RTT = 50ms)
  sync.recordPong(3000, 3030, 3050);

  const best = sync.getBestSample();
  assert.ok(best !== null);
  assert.equal(best.rtt, 20);
  assert.equal(best.offset, 5);
  assert.equal(sync.getEstimatedOffset(), 5);
  assert.equal(sync.getEstimatedServerNow(10000), 10005);
});

test('calculateTargetPosition correctly calculates playing position with elapsed time and delay trim', () => {
  const serverTime = 10000;
  const estimatedServerNow = 15000; // 5000ms elapsed
  const positionMs = 20000; // base position
  const delayTrimMs = -100; // e.g. 100ms bluetooth lag compensation

  // When playing: positionMs + elapsed + delayTrimMs = 20000 + 5000 - 100 = 24900
  const playingTarget = calculateTargetPosition(
    positionMs,
    true,
    serverTime,
    estimatedServerNow,
    delayTrimMs,
    60000
  );
  assert.equal(playingTarget, 24900);

  // When paused: positionMs + delayTrimMs = 20000 - 100 = 19900
  const pausedTarget = calculateTargetPosition(
    positionMs,
    false,
    serverTime,
    estimatedServerNow,
    delayTrimMs,
    60000
  );
  assert.equal(pausedTarget, 19900);
});

test('evaluateDriftAction enforces threshold rules (<40ms none, 40-1500ms nudge, >1500ms seek)', () => {
  // Drift = 25ms (< 40ms) -> none
  const d1 = evaluateDriftAction(1025, 1000);
  assert.equal(d1.action, 'none');
  assert.equal(d1.suggestedPlaybackRate, 1.0);

  // Drift = 300ms (between 40ms and 1500ms, local is ahead) -> nudge, slow down to 0.95
  const d2 = evaluateDriftAction(1300, 1000);
  assert.equal(d2.action, 'nudge');
  assert.equal(d2.suggestedPlaybackRate, 0.95);

  // Drift = -300ms (local is behind) -> nudge, speed up to 1.05
  const d3 = evaluateDriftAction(700, 1000);
  assert.equal(d3.action, 'nudge');
  assert.equal(d3.suggestedPlaybackRate, 1.05);

  // Drift = 1800ms (> 1500ms) -> hard-seek
  const d4 = evaluateDriftAction(2800, 1000);
  assert.equal(d4.action, 'hard-seek');
});
