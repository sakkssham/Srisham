/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBatteryCritical,
  getBatteryColorClass,
  formatBatteryStatus,
  DeviceBatteryInfo,
} from './battery.js';

test('isBatteryCritical detects low power states', () => {
  // Normal battery
  const b1: DeviceBatteryInfo = { level: 85, charging: false, updatedAt: Date.now() };
  assert.equal(isBatteryCritical(b1), false);

  // Boundary 20%
  const b2: DeviceBatteryInfo = { level: 20, charging: false, updatedAt: Date.now() };
  assert.equal(isBatteryCritical(b2), true);

  // Critical 12%
  const b3: DeviceBatteryInfo = { level: 12, charging: false, updatedAt: Date.now() };
  assert.equal(isBatteryCritical(b3), true);

  // Low power mode flag active even at 45%
  const b4: DeviceBatteryInfo = { level: 45, charging: false, isLowPowerMode: true, updatedAt: Date.now() };
  assert.equal(isBatteryCritical(b4), true);

  // Null/undefined
  assert.equal(isBatteryCritical(null), false);
  assert.equal(isBatteryCritical(undefined), false);
});

test('getBatteryColorClass returns correct styling based on level and charging', () => {
  // Charging takes precedence (cyan)
  const chargingBat: DeviceBatteryInfo = { level: 15, charging: true, updatedAt: Date.now() };
  assert.equal(getBatteryColorClass(chargingBat).text, 'text-cyan-400');

  // Critical non-charging (rose)
  const criticalBat: DeviceBatteryInfo = { level: 18, charging: false, updatedAt: Date.now() };
  assert.equal(getBatteryColorClass(criticalBat).text, 'text-rose-400');

  // Medium battery (amber)
  const medBat: DeviceBatteryInfo = { level: 38, charging: false, updatedAt: Date.now() };
  assert.equal(getBatteryColorClass(medBat).text, 'text-amber-400');

  // Healthy battery (emerald)
  const goodBat: DeviceBatteryInfo = { level: 82, charging: false, updatedAt: Date.now() };
  assert.equal(getBatteryColorClass(goodBat).text, 'text-emerald-400');
});

test('formatBatteryStatus produces clear readable summary', () => {
  const bat: DeviceBatteryInfo = { level: 75, charging: true, isLowPowerMode: false, updatedAt: Date.now() };
  assert.equal(formatBatteryStatus(bat), '75% (Charging)');

  const lpmBat: DeviceBatteryInfo = { level: 19, charging: false, isLowPowerMode: true, updatedAt: Date.now() };
  assert.equal(formatBatteryStatus(lpmBat), '19% [Low Power Mode]');
});
