/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface DeviceBatteryInfo {
  level: number; // 0 - 100 percentage
  charging: boolean;
  isLowPowerMode?: boolean;
  isManual?: boolean;
  updatedAt: number;
}

/**
 * Checks if the battery indicates a warning state (<= 20% or explicitly in Low Power Mode).
 * Low battery / Low Power Mode on Android or iOS suspends background websockets and network polling,
 * which directly threatens real-time music follower sync.
 */
export function isBatteryCritical(battery?: DeviceBatteryInfo | null): boolean {
  if (!battery) return false;
  return battery.isLowPowerMode === true || battery.level <= 20;
}

/**
 * Returns Tailwind color classes based on battery level and charging state.
 */
export function getBatteryColorClass(battery?: DeviceBatteryInfo | null): {
  text: string;
  bg: string;
  border: string;
} {
  if (!battery) {
    return {
      text: 'text-neutral-400',
      bg: 'bg-neutral-800/60',
      border: 'border-neutral-700/60',
    };
  }

  if (battery.charging) {
    return {
      text: 'text-cyan-400',
      bg: 'bg-cyan-950/60',
      border: 'border-cyan-800/60',
    };
  }

  if (isBatteryCritical(battery)) {
    return {
      text: 'text-rose-400',
      bg: 'bg-rose-950/60',
      border: 'border-rose-800/60',
    };
  }

  if (battery.level <= 40) {
    return {
      text: 'text-amber-400',
      bg: 'bg-amber-950/60',
      border: 'border-amber-800/60',
    };
  }

  return {
    text: 'text-emerald-400',
    bg: 'bg-emerald-950/60',
    border: 'border-emerald-800/60',
  };
}

/**
 * Human-readable battery status string.
 */
export function formatBatteryStatus(battery?: DeviceBatteryInfo | null): string {
  if (!battery) return 'Unknown';
  const chargingText = battery.charging ? ' (Charging)' : '';
  const lpmText = battery.isLowPowerMode ? ' [Low Power Mode]' : '';
  return `${battery.level}%${chargingText}${lpmText}`;
}
