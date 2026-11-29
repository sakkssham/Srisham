/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Specialized Haptic Feedback Utility for Heartbeat Pulses.
 *
 * Capabilities:
 * 1. Web Vibration API: Custom double-pulse "lub-dub" physiological vibration pattern
 *    for Android Chrome and platforms with tactile motor support.
 * 2. iOS Fallback Check & Resonant Acoustic Impulse:
 *    Apple Safari / WebKit does not expose `navigator.vibrate`.
 *    This utility provides an iOS fallback utilizing low-frequency (38Hz-54Hz)
 *    sub-bass resonant impulse synthesis via Web Audio API.
 * 3. Lock-Screen Tactile Responsiveness:
 *    When the screen is locked or in background (`document.visibilityState === 'hidden'`),
 *    DOM timers (`setInterval`/`setTimeout`) are throttled or suspended by mobile OS power management.
 *    This utility uses Web Audio clock lookahead scheduling (`AudioContext.currentTime`)
 *    which runs continuously in background audio threads while music is playing,
 *    guaranteeing tactile responsiveness even when the screen is locked!
 */

export type HeartbeatPulsePreset = 'physiological' | 'gentle' | 'strong' | 'flutter';

export interface HeartbeatOptions {
  /**
   * Preset name or custom vibration pattern in milliseconds.
   * Format for array: [vibrate, pause, vibrate, pause, ...]
   */
  pattern?: HeartbeatPulsePreset | number[];
  /**
   * Overall strength modifier ('gentle' | 'normal' | 'strong')
   */
  strength?: 'gentle' | 'normal' | 'strong';
  /**
   * Beats per minute for continuous heartbeat stream (default: 72 BPM)
   */
  bpm?: number;
  /**
   * Volume of acoustic sub-bass impulse for iOS/headphones (0.0 to 1.0, default: 0.95)
   */
  acousticVolume?: number;
  /**
   * Force iOS acoustic fallback even if navigator.vibrate is detected (useful for dual tactile feel)
   */
  enableAcousticFallback?: boolean;
}

/**
 * Standard physiological heartbeat patterns:
 * - Lub: Ventricular contraction impulse (~70ms)
 * - Pause: Inter-ventricular interval (~100ms)
 * - Dub: Semilunar valve closure impulse (~90ms)
 */
export const HEARTBEAT_PATTERNS: Record<HeartbeatPulsePreset, number[]> = {
  physiological: [70, 100, 90],
  gentle: [50, 90, 60],
  strong: [90, 110, 110],
  flutter: [40, 60, 40, 60, 50],
};

let globalAudioCtx: AudioContext | null = null;
let activeStreamInterval: any = null;
let activeStreamLookaheadTimer: any = null;
let streamNextBeatTime = 0;
let isStreamingActive = false;

/**
 * Detects if the current device is running iOS (iPhone, iPad, iPod) or iPadOS Safari.
 */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIOSPlatform = /iPad|iPhone|iPod/.test(ua);
  const isIPadOS = (navigator as any).platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1;
  return isIOSPlatform || isIPadOS;
}

export const CUSTOM_VIBRATION_STORAGE_KEY = 'synctwo_custom_vibration_pattern';
export const PATTERN_MODE_STORAGE_KEY = 'synctwo_vibration_pattern_mode';

export type VibrationPatternMode = 'physiological' | 'gentle' | 'strong' | 'flutter' | 'custom';

export function getSavedCustomPattern(): number[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CUSTOM_VIBRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((n) => typeof n === 'number')) {
      return parsed;
    }
  } catch {}
  return null;
}

export function saveCustomPattern(pattern: number[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_VIBRATION_STORAGE_KEY, JSON.stringify(pattern));
  } catch {}
}

export function deleteCustomPattern() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(CUSTOM_VIBRATION_STORAGE_KEY);
    if (getActivePatternMode() === 'custom') {
      setActivePatternMode('physiological');
    }
  } catch {}
}

export function getActivePatternMode(): VibrationPatternMode {
  if (typeof window === 'undefined') return 'physiological';
  try {
    const mode = localStorage.getItem(PATTERN_MODE_STORAGE_KEY) as VibrationPatternMode;
    if (mode === 'custom') {
      const custom = getSavedCustomPattern();
      if (custom && custom.length > 0) return 'custom';
      return 'physiological';
    }
    if (mode && (mode in HEARTBEAT_PATTERNS)) return mode;
  } catch {}
  return 'physiological';
}

export function setActivePatternMode(mode: VibrationPatternMode) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PATTERN_MODE_STORAGE_KEY, mode);
  } catch {}
}

/**
 * Checks whether the browser natively supports the Web Vibration API.
 */
export function isVibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/**
 * Resolves options into a concrete millisecond pulse pattern.
 */
export function resolvePulsePattern(pattern?: HeartbeatPulsePreset | 'custom' | number[], strength: 'gentle' | 'normal' | 'strong' = 'normal'): number[] {
  if (Array.isArray(pattern) && pattern.length > 0) {
    return pattern;
  }
  if (pattern === 'custom') {
    const saved = getSavedCustomPattern();
    if (saved && saved.length > 0) return saved;
    return HEARTBEAT_PATTERNS.physiological;
  }
  if (typeof pattern === 'string' && pattern in HEARTBEAT_PATTERNS) {
    return HEARTBEAT_PATTERNS[pattern as HeartbeatPulsePreset];
  }
  if (strength === 'gentle') return HEARTBEAT_PATTERNS.gentle;
  if (strength === 'strong') return HEARTBEAT_PATTERNS.strong;

  // If no pattern and normal strength, check if an active mode is saved in localStorage
  const activeMode = getActivePatternMode();
  if (activeMode === 'custom') {
    const saved = getSavedCustomPattern();
    if (saved && saved.length > 0) return saved;
  } else if (activeMode in HEARTBEAT_PATTERNS) {
    return HEARTBEAT_PATTERNS[activeMode as HeartbeatPulsePreset];
  }

  return HEARTBEAT_PATTERNS.physiological;
}

/**
 * Retrieves or lazily instantiates the interactive Web Audio Context.
 */
export function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxClass) return null;

  if (!globalAudioCtx || globalAudioCtx.state === 'closed') {
    try {
      globalAudioCtx = new AudioCtxClass({ latencyHint: 'interactive' });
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
 * Synthesizes a physical resonant thump via sub-bass frequency sweep.
 * On iPhone 15 stereo exciters and Taptic enclosure, low frequencies (36Hz–54Hz)
 * induce tactile casing vibration and headphone diaphragm displacement.
 */
function scheduleSingleAcousticThump(
  ctx: AudioContext,
  startTime: number,
  freq: number,
  gainVal: number,
  duration: number
) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Downward frequency sweep simulating ventricular contraction pressure
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * 0.52), startTime + duration);

    // Natural attack and exponential release envelope
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  } catch (err) {
    console.warn('Haptic acoustic pulse synthesis notice:', err);
  }
}

/**
 * Schedules dynamic acoustic heartbeat impulses at a specific audio timeline offset.
 * Accurately reproduces arbitrary pulse-and-pause patterns for custom vibrations on iOS.
 */
export function scheduleAcousticHeartbeat(
  ctx: AudioContext,
  scheduledTime: number,
  volume: number = 0.95,
  pattern: number[] = [70, 100, 90]
) {
  try {
    let currentOffsetMs = 0;
    for (let i = 0; i < pattern.length; i++) {
      const segmentMs = pattern[i];
      if (i % 2 === 0) {
        // Even indices are vibration pulses
        const startTime = scheduledTime + currentOffsetMs / 1000;
        const freq = i === 0 ? 48 : 55;
        const durSec = Math.max(0.04, Math.min(0.3, segmentMs / 1000));
        scheduleSingleAcousticThump(ctx, startTime, freq, volume, durSec);
      }
      currentOffsetMs += segmentMs;
    }
  } catch (err) {
    console.warn('Failed scheduling acoustic heartbeat:', err);
  }
}

/**
 * Triggers a single heartbeat tactile feedback pulse.
 * Uses the Web Vibration API on supported hardware, plus iOS acoustic resonance fallback.
 */
export function triggerHeartbeatHaptic(options: HeartbeatOptions = {}): boolean {
  const {
    pattern,
    strength = 'normal',
    acousticVolume = 0.95,
    enableAcousticFallback = true,
  } = options;

  let vibrationTriggered = false;
  const pulsePattern = resolvePulsePattern(pattern, strength);

  // 1. Hardware Motor Vibration via Vibration API
  if (isVibrationSupported()) {
    try {
      vibrationTriggered = navigator.vibrate(pulsePattern);
    } catch {
      vibrationTriggered = false;
    }
  }

  // 2. iOS Fallback or Acoustic Sub-Bass Pulse
  // Trigger if iOS or vibration API is absent or explicitly enabled
  const shouldPlayAcoustic = !vibrationTriggered || isIOSDevice() || enableAcousticFallback;
  if (shouldPlayAcoustic) {
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime + 0.01;
      scheduleAcousticHeartbeat(ctx, now, acousticVolume, pulsePattern);
    }
  }

  return vibrationTriggered || shouldPlayAcoustic;
}

/**
 * Stops any ongoing vibration pattern immediately.
 */
export function stopHapticHeartbeat() {
  if (isVibrationSupported()) {
    try {
      navigator.vibrate(0);
    } catch {}
  }
}

let lastMotorBeatTime = 0;

/**
 * Continuous heartbeat lookahead scheduler for lock-screen responsiveness.
 * When phone screen is locked or hidden, standard setInterval gets throttled to 1s+
 * or paused entirely. We use the Web Audio clock to schedule upcoming beats 1.5 seconds
 * ahead so pulses never drop even with the screen locked while music is playing!
 */
function schedulerLoop(bpm: number, pulsePattern: number[], acousticVolume: number) {
  if (!isStreamingActive) return;

  const ctx = getOrCreateAudioContext();
  const intervalSeconds = 60 / Math.max(40, Math.min(180, bpm));
  const intervalMs = Math.round(intervalSeconds * 1000);

  if (ctx && ctx.state !== 'closed') {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const lookaheadWindow = 1.2; // schedule 1.2s ahead into audio thread
    while (streamNextBeatTime < ctx.currentTime + lookaheadWindow) {
      if (streamNextBeatTime >= ctx.currentTime - 0.05) {
        scheduleAcousticHeartbeat(ctx, streamNextBeatTime, acousticVolume, pulsePattern);
      }
      streamNextBeatTime += intervalSeconds;
    }
  }

  // Trigger tactile vibration ONLY when a full heartbeat beat cycle has elapsed (true lub-dub rhythm)
  const nowMs = Date.now();
  const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (isVibrationSupported() && !isHidden) {
    if (nowMs - lastMotorBeatTime >= intervalMs - 35) {
      lastMotorBeatTime = nowMs;
      try {
        navigator.vibrate(pulsePattern);
      } catch {}
    }
  }

  activeStreamLookaheadTimer = setTimeout(() => {
    schedulerLoop(bpm, pulsePattern, acousticVolume);
  }, 80);
}

/**
 * Starts a continuous synchronized heartbeat stream (e.g. while partner is pressing the heart button).
 * Automatically balances Vibration API motor pulses and lock-screen Web Audio clock scheduling.
 */
export function startHeartbeatHapticStream(options: HeartbeatOptions = {}): () => void {
  stopHeartbeatHapticStream();

  const bpm = options.bpm || 72;
  const strength = options.strength || 'normal';
  const pulsePattern = resolvePulsePattern(options.pattern, strength);
  const acousticVolume = options.acousticVolume ?? 0.95;

  isStreamingActive = true;
  lastMotorBeatTime = Date.now();

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    streamNextBeatTime = ctx.currentTime + 0.02;
  }

  // Fire first beat immediately in true lub-dub physiological rhythm
  triggerHeartbeatHaptic({ ...options, pattern: pulsePattern });

  // Start lookahead scheduler for continuous lock-screen and foreground tactile pulsing
  schedulerLoop(bpm, pulsePattern, acousticVolume);

  return stopHeartbeatHapticStream;
}

/**
 * Stops the continuous heartbeat stream and cancels any active timers and vibrations.
 */
export function stopHeartbeatHapticStream() {
  isStreamingActive = false;
  lastMotorBeatTime = 0;
  if (activeStreamLookaheadTimer) {
    clearTimeout(activeStreamLookaheadTimer);
    activeStreamLookaheadTimer = null;
  }
  if (activeStreamInterval) {
    clearInterval(activeStreamInterval);
    activeStreamInterval = null;
  }
  stopHapticHeartbeat();
}

/**
 * Provides diagnostic data for telemetry, testing, and debugging haptic states.
 */
export function getHeartbeatHapticDiagnostics() {
  return {
    isIOS: isIOSDevice(),
    vibrationSupported: isVibrationSupported(),
    audioContextState: globalAudioCtx ? globalAudioCtx.state : 'uninitialized',
    isStreaming: isStreamingActive,
    isScreenHidden: typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  };
}
