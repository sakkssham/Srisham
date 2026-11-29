/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import {
  DeviceBatteryInfo,
  isBatteryCritical,
  getBatteryColorClass,
  formatBatteryStatus,
} from '../lib/battery.js';
import {
  Battery,
  BatteryCharging,
  BatteryMedium,
  BatteryWarning,
  Zap,
  AlertTriangle,
  Info,
  X,
  Sliders,
  ShieldAlert,
} from 'lucide-react';

interface PartnerBatteryIndicatorProps {
  myIdentity: UserIdentity;
  partnerIdentity: UserIdentity;
  partnerConnected: boolean;
  partnerBattery: DeviceBatteryInfo | null;
  myBattery: DeviceBatteryInfo | null;
  onUpdateMyBattery: (battery: Partial<DeviceBatteryInfo>) => void;
}

export const PartnerBatteryIndicator: React.FC<PartnerBatteryIndicatorProps> = ({
  myIdentity,
  partnerIdentity,
  partnerConnected,
  partnerBattery,
  myBattery,
  onUpdateMyBattery,
}) => {
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [manualLevel, setManualLevel] = useState<number>(myBattery?.level ?? 75);
  const [manualLpm, setManualLpm] = useState<boolean>(myBattery?.isLowPowerMode ?? false);
  const [manualCharging, setManualCharging] = useState<boolean>(myBattery?.charging ?? false);

  const isCritical = partnerConnected && isBatteryCritical(partnerBattery);
  const colors = getBatteryColorClass(partnerBattery);

  // Pick appropriate icon
  let IconComponent = Battery;
  if (partnerBattery?.charging) {
    IconComponent = BatteryCharging;
  } else if (isCritical) {
    IconComponent = BatteryWarning;
  } else if (partnerBattery && partnerBattery.level <= 50) {
    IconComponent = BatteryMedium;
  }

  const handleSaveManualBattery = (level: number, charging: boolean, isLowPowerMode: boolean) => {
    setManualLevel(level);
    setManualCharging(charging);
    setManualLpm(isLowPowerMode);
    const batInfo: DeviceBatteryInfo = {
      level,
      charging,
      isLowPowerMode,
      isManual: true,
      updatedAt: Date.now(),
    };
    localStorage.setItem('synctwo_battery_manual', JSON.stringify(batInfo));
    onUpdateMyBattery(batInfo);
  };

  return (
    <>
      {/* Battery Pill in Top Bar */}
      <button
        type="button"
        onClick={() => setShowDetailModal(true)}
        aria-label={`Partner battery: ${partnerBattery ? formatBatteryStatus(partnerBattery) : 'Not reported'}`}
        className={`liquid-glass-pill flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all duration-200 active:scale-95 cursor-pointer ${
          !partnerConnected
            ? 'opacity-60 text-white/50'
            : isCritical
            ? 'bg-rose-500/20 border-rose-500/40 text-rose-200 animate-pulse shadow-md shadow-rose-500/20'
            : `${colors.bg} ${colors.border} ${colors.text} hover:brightness-110`
        }`}
      >
        <IconComponent className={`w-3.5 h-3.5 shrink-0 ${colors.text}`} />
        <span className="font-mono text-[11px] font-bold">
          {partnerConnected && partnerBattery ? `${partnerBattery.level}%` : '—'}
        </span>
        {partnerBattery?.charging && (
          <Zap className="w-2.5 h-2.5 text-cyan-300 shrink-0 fill-current" />
        )}
        {isCritical && (
          <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
        )}
      </button>

      {/* Battery Detail & Sync Power Impact Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-2xl transition-all duration-300">
          <div className="liquid-glass-card w-full max-w-sm rounded-[32px] p-5 shadow-2xl space-y-4 text-neutral-100 relative overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="specular-glint" />

            {/* Header */}
            <div className="flex items-center justify-between pb-2.5 border-b border-white/10 relative z-10">
              <div className="flex items-center gap-2">
                <div className="p-2 liquid-glass-pill rounded-xl text-emerald-300 border border-emerald-400/30">
                  <Battery className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white tracking-tight">Device Power &amp; Sync</h3>
                  <p className="text-[11px] text-white/60">Battery impact on real-time sync</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="p-1.5 text-white/60 hover:text-white rounded-full hover:bg-white/10 transition active:scale-90"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Partner's Battery Card */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5 backdrop-blur-md relative z-10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-white/60 uppercase tracking-wide">
                  {partnerIdentity}’s Device
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    !partnerConnected
                      ? 'bg-white/10 text-white/50 border-white/10'
                      : isCritical
                      ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {!partnerConnected
                    ? 'Offline'
                    : isCritical
                    ? 'Low Power Alert'
                    : 'Optimal Power'}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <div className="flex items-center gap-2">
                  <IconComponent className={`w-5 h-5 ${colors.text}`} />
                  <span className="text-2xl font-mono font-bold text-white">
                    {partnerConnected && partnerBattery ? `${partnerBattery.level}%` : 'Not Reported'}
                  </span>
                </div>
                <div className="text-right text-[11px] text-white/60 font-medium">
                  {partnerBattery?.charging ? (
                    <span className="text-cyan-300 flex items-center gap-1">
                      <Zap className="w-3 h-3 fill-current" /> Fast Charging
                    </span>
                  ) : partnerBattery?.isLowPowerMode ? (
                    <span className="text-rose-300 font-semibold">Low Power Mode Active</span>
                  ) : (
                    <span>On Battery</span>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              {partnerBattery && (
                <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      partnerBattery.charging
                        ? 'bg-cyan-400'
                        : isCritical
                        ? 'bg-rose-500'
                        : partnerBattery.level <= 40
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${partnerBattery.level}%` }}
                  />
                </div>
              )}
            </div>

            {/* Why Battery Matters Warning */}
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200/90 leading-relaxed backdrop-blur-md relative z-10">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <p>
                <strong>Why battery level matters:</strong> When battery drops below 20% or Low Power Mode is enabled, both Android and iOS aggressively throttle background network sockets, which can cause audio sync drift or delays.
              </p>
            </div>

            {/* My Device Battery Section & Quick iOS Sync */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5 backdrop-blur-md relative z-10">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white/80">My Device ({myIdentity})</span>
                <span className="text-white/60 font-mono">
                  {myBattery ? `${myBattery.level}%` : 'Auto / Not set'}
                </span>
              </div>

              {/* Quick battery level updater */}
              <div className="space-y-2 pt-1 border-t border-white/10">
                <div className="flex items-center justify-between text-[11px] text-white/60">
                  <span>Reported Battery Level:</span>
                  <span className="font-mono text-emerald-300 font-bold">{manualLevel}%</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="100"
                  step="5"
                  value={manualLevel}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    handleSaveManualBattery(val, manualCharging, manualLpm);
                  }}
                  className="liquid-range w-full cursor-pointer h-1.5 rounded-lg"
                  aria-label="Set manual battery level"
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const nextLpm = !manualLpm;
                      handleSaveManualBattery(manualLevel, manualCharging, nextLpm);
                    }}
                    className={`flex-1 py-1.5 px-2.5 rounded-xl text-[10px] font-semibold border transition-all cursor-pointer ${
                      manualLpm
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                        : 'liquid-glass-pill border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    {manualLpm ? '⚠️ Low Power Mode: ON' : 'Low Power Mode: OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextCharging = !manualCharging;
                      handleSaveManualBattery(manualLevel, nextCharging, manualLpm);
                    }}
                    className={`flex-1 py-1.5 px-2.5 rounded-xl text-[10px] font-semibold border transition-all flex items-center justify-center gap-1 cursor-pointer ${
                      manualCharging
                        ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                        : 'liquid-glass-pill border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>{manualCharging ? 'Charging: YES' : 'Charging: NO'}</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowDetailModal(false)}
              className="w-full py-3 rounded-2xl liquid-glass-pill border border-white/15 hover:bg-white/15 text-xs font-bold text-white transition-all cursor-pointer active:scale-[0.99] relative z-10"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
