/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEARTBEAT_PATTERNS,
  resolvePulsePattern,
  isVibrationSupported,
  isIOSDevice,
  triggerHeartbeatHaptic,
  startHeartbeatHapticStream,
  stopHeartbeatHapticStream,
  getHeartbeatHapticDiagnostics,
  getSavedCustomPattern,
  saveCustomPattern,
  deleteCustomPattern,
  getActivePatternMode,
  setActivePatternMode,
} from './haptic-heartbeat.js';

test('resolvePulsePattern returns physiological default lub-dub pattern', () => {
  const pattern = resolvePulsePattern();
  assert.deepEqual(pattern, [70, 100, 90]);
});

test('resolvePulsePattern resolves preset names correctly', () => {
  assert.deepEqual(resolvePulsePattern('gentle'), [50, 90, 60]);
  assert.deepEqual(resolvePulsePattern('strong'), [90, 110, 110]);
  assert.deepEqual(resolvePulsePattern('flutter'), [40, 60, 40, 60, 50]);
});

test('resolvePulsePattern respects custom numeric pulse array', () => {
  const custom = [85, 120, 95];
  assert.deepEqual(resolvePulsePattern(custom), [85, 120, 95]);
});

test('resolvePulsePattern falls back appropriately on invalid or empty arrays', () => {
  assert.deepEqual(resolvePulsePattern([], 'gentle'), [50, 90, 60]);
  assert.deepEqual(resolvePulsePattern(undefined, 'strong'), [90, 110, 110]);
});

test('Vibration API integration tests with mock navigator', () => {
  let vibrateCalls: (number | number[])[] = [];

  // Mock global navigator
  const originalNavigator = globalThis.navigator;
  const mockNavigator: any = {
    vibrate: (pattern: number | number[]) => {
      vibrateCalls.push(pattern);
      return true;
    },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
  };

  Object.defineProperty(globalThis, 'navigator', {
    value: mockNavigator,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(isVibrationSupported(), true);
    assert.equal(isIOSDevice(), false);

    // Trigger single pulse
    const result = triggerHeartbeatHaptic({ pattern: 'gentle' });
    assert.equal(result, true);
    assert.equal(vibrateCalls.length, 1);
    assert.deepEqual(vibrateCalls[0], [50, 90, 60]);

    // Test stop
    stopHeartbeatHapticStream();
    assert.equal(vibrateCalls[vibrateCalls.length - 1], 0);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  }
});

test('iOS fallback detection and graceful fallback handling', () => {
  const originalNavigator = globalThis.navigator;
  const mockIOSNavigator: any = {
    // Safari on iOS does NOT define navigator.vibrate
    vibrate: undefined,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    platform: 'iPhone',
    maxTouchPoints: 5,
  };

  Object.defineProperty(globalThis, 'navigator', {
    value: mockIOSNavigator,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(isVibrationSupported(), false);
    assert.equal(isIOSDevice(), true);

    const diagnostics = getHeartbeatHapticDiagnostics();
    assert.equal(diagnostics.isIOS, true);
    assert.equal(diagnostics.vibrationSupported, false);

    // Triggering should not throw even without navigator.vibrate
    assert.doesNotThrow(() => {
      triggerHeartbeatHaptic({ strength: 'normal' });
    });

    // Stream lifecycle test
    assert.doesNotThrow(() => {
      const stop = startHeartbeatHapticStream({ bpm: 80 });
      assert.equal(getHeartbeatHapticDiagnostics().isStreaming, true);
      stop();
      assert.equal(getHeartbeatHapticDiagnostics().isStreaming, false);
    });
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  }
});

test('Custom vibration pattern saving, retrieval, deletion, and resolution', () => {
  // Mock localStorage and window in node environment
  const mockStorage: Record<string, string> = {};
  const mockLocalStorage = {
    getItem: (k: string) => mockStorage[k] ?? null,
    setItem: (k: string, v: string) => { mockStorage[k] = String(v); },
    removeItem: (k: string) => { delete mockStorage[k]; },
    clear: () => { Object.keys(mockStorage).forEach(k => delete mockStorage[k]); },
  };

  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;

  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    // When empty, getSavedCustomPattern returns null and resolve returns physiological
    assert.equal(getSavedCustomPattern(), null);
    assert.deepEqual(resolvePulsePattern('custom'), [70, 100, 90]);

    // Save custom pattern
    const recordedPattern = [120, 80, 200, 90, 150];
    saveCustomPattern(recordedPattern);
    assert.deepEqual(getSavedCustomPattern(), recordedPattern);

    // resolvePulsePattern('custom') now returns the saved pattern
    assert.deepEqual(resolvePulsePattern('custom'), recordedPattern);

    // Set active mode to 'custom'
    setActivePatternMode('custom');
    assert.equal(getActivePatternMode(), 'custom');
    // Default resolvePulsePattern() without arguments should now return the custom pattern!
    assert.deepEqual(resolvePulsePattern(), recordedPattern);

    // Preset selection updates active mode
    setActivePatternMode('flutter');
    assert.equal(getActivePatternMode(), 'flutter');
    assert.deepEqual(resolvePulsePattern(), HEARTBEAT_PATTERNS.flutter);

    // Delete custom pattern
    setActivePatternMode('custom');
    deleteCustomPattern();
    assert.equal(getSavedCustomPattern(), null);
    assert.equal(getActivePatternMode(), 'physiological');
  } finally {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  }
});
