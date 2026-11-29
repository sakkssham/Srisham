/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Universal Mobile Haptic & Acoustic Heartbeat Engine.
 *
 * Problem on iOS Safari:
 * 1. Apple disables `navigator.vibrate` on all iOS Safari browsers.
 * 2. When screen is locked, standard DOM timers can sleep UNLESS the audio pipeline is active.
 *
 * Solution:
 * We combine:
 * 1. Hardware motor vibration via `navigator.vibrate` (for Android / supported hardware)
 * 2. Low-frequency acoustic sub-bass resonant impulse (35Hz-50Hz) via Web Audio API.
 *    On iPhone 15 / iOS stereo speakers and Taptic Engine housing, a resonant sub-bass burst
 *    induces physical casing vibration and tactile feedback in earphones/AirPods,
 *    even when the phone is locked while music is playing!
 */

import {
  triggerHeartbeatHaptic,
  stopHeartbeatHapticStream,
  startHeartbeatHapticStream,
  isVibrationSupported,
  isIOSDevice,
  HEARTBEAT_PATTERNS,
} from './haptic-heartbeat.js';

let globalAudioCtx: AudioContext | null = null;

export function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxClass) return null;

  if (!globalAudioCtx || globalAudioCtx.state === 'closed') {
    try {
      globalAudioCtx = new AudioCtxClass({
        latencyHint: 'interactive',
      });
    } catch {
      try {
        globalAudioCtx = new AudioCtxClass();
      } catch {
        return null;
      }
    }
  }

  if (globalAudioCtx.state === 'suspended') {
    globalAudioCtx.resume().catch(() => {});
  }

  return globalAudioCtx;
}

/**
 * Play a single physiological "thump"
 */
function playSingleThump(ctx: AudioContext, startTime: number, freq: number, gainVal: number, duration: number) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Frequency slide down to simulate ventricle contraction pressure
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * 0.55), startTime + duration);

    // Natural attack and decay envelope
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  } catch (e) {
    console.warn('Haptic audio pulse synthesis error:', e);
  }
}

/**
 * Play full "lub-dub" double heartbeat pulse
 * Lub: ~45Hz, Dub: ~55Hz
 */
export function playHeartbeatAcousticThump() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + 0.01;
    // Lub (first sound)
    playSingleThump(ctx, now, 48, 0.95, 0.09);
    // Dub (second sound ~110ms later)
    playSingleThump(ctx, now + 0.12, 56, 0.85, 0.11);
  } catch (err) {
    console.warn('Could not trigger acoustic heartbeat pulse:', err);
  }
}

export {
  triggerHeartbeatHaptic,
  stopHeartbeatHapticStream,
  startHeartbeatHapticStream,
  isVibrationSupported,
  isIOSDevice,
  HEARTBEAT_PATTERNS,
};

/**
 * Universal dual haptic trigger:
 * Fires physical motor (Android) + Acoustic Taptic sub-bass (iPhone / iOS / Background)
 */
export function triggerUniversalHeartbeatPulse(strength: 'gentle' | 'normal' | 'strong' = 'normal') {
  return triggerHeartbeatHaptic({ strength });
}

export function stopUniversalHeartbeatPulse() {
  stopHeartbeatHapticStream();
}
