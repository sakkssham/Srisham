/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PingSample {
  t0: number; // Client time when ping was sent
  serverNow: number; // Server time when ping was processed
  t1: number; // Client time when pong was received
  rtt: number; // Round-trip time (t1 - t0)
  offset: number; // serverNow - (t0 + rtt / 2)
}

export type DriftAction = 'none' | 'nudge' | 'hard-seek';

export interface DriftEvaluation {
  driftMs: number; // positive = local is ahead of target, negative = local is behind
  action: DriftAction;
  suggestedPlaybackRate: number; // 1.0 for normal, 0.95-1.05 for nudging
}

export class ClockSync {
  private samples: PingSample[] = [];
  private maxSamples: number = 8;

  constructor(maxSamples = 8) {
    this.maxSamples = maxSamples;
  }

  public recordPong(t0: number, serverNow: number, t1: number): PingSample {
    const rtt = Math.max(0, t1 - t0);
    const offset = serverNow - (t0 + rtt / 2);
    const sample: PingSample = { t0, serverNow, t1, rtt, offset };

    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    return sample;
  }

  public getBestSample(): PingSample | null {
    if (this.samples.length === 0) return null;
    return this.samples.reduce((best, cur) => (cur.rtt < best.rtt ? cur : best), this.samples[0]);
  }

  public getEstimatedOffset(): number {
    const best = this.getBestSample();
    return best ? best.offset : 0;
  }

  public getEstimatedServerNow(clientNow: number = Date.now()): number {
    return clientNow + this.getEstimatedOffset();
  }

  public getLatestRtt(): number {
    if (this.samples.length === 0) return 0;
    return this.samples[this.samples.length - 1].rtt;
  }

  public reset(): void {
    this.samples = [];
  }
}

/**
 * Calculates the follower's expected target position in milliseconds.
 *
 * target = positionMs + (estimatedServerNow - serverTime) + delayTrimMs
 */
export function calculateTargetPosition(
  positionMs: number,
  isPlaying: boolean,
  serverTime: number,
  estimatedServerNow: number,
  delayTrimMs: number = 0,
  durationMs: number = 60000
): number {
  if (!isPlaying) {
    const target = positionMs + delayTrimMs;
    return Math.max(0, Math.min(target, durationMs));
  }
  const elapsed = Math.max(0, estimatedServerNow - serverTime);
  const target = positionMs + elapsed + delayTrimMs;
  return Math.max(0, Math.min(target, durationMs));
}

/**
 * Evaluates follower drift according to the prompt spec:
 * - < 40 ms: do nothing ('none')
 * - 40 ms to ~1500 ms: nudge slightly ('nudge', adjust playbackRate)
 * - > 1500 ms: hard-seek ('hard-seek')
 */
export function evaluateDriftAction(
  currentPositionMs: number,
  targetPositionMs: number
): DriftEvaluation {
  const driftMs = currentPositionMs - targetPositionMs;
  const absDrift = Math.abs(driftMs);

  if (absDrift < 40) {
    return {
      driftMs,
      action: 'none',
      suggestedPlaybackRate: 1.0,
    };
  }

  if (absDrift <= 1500) {
    // If local is ahead (drift > 0), slow down to 0.95 so target catches up
    // If local is behind (drift < 0), speed up to 1.05 so local catches up
    const suggestedRate = driftMs > 0 ? 0.95 : 1.05;
    return {
      driftMs,
      action: 'nudge',
      suggestedPlaybackRate: suggestedRate,
    };
  }

  return {
    driftMs,
    action: 'hard-seek',
    suggestedPlaybackRate: 1.0,
  };
}
