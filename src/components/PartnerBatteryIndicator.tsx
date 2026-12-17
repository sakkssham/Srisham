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
      <button
        type="button"
        onClick={() => setShowDetailModal(true)}
        aria-label={`Partner battery: ${partnerBattery ? formatBatteryStatus(partnerBattery) : 'Not reported'}`}
        className={`surface-control flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium transition-opacity duration-200 active:scale-95 cursor-pointer ${
          !partnerConnected
            ? 'opacity-60 text-white/38'
            : isCritical
            ? 'bg-[#1A1215] border-rose-400/30 text-rose-200'
            : 'text-white'
        }`}
      >
        <IconComponent className={`w-3.5 h-3.5 shrink-0 ${colors.text}`} strokeWidth={1.6} />
        <span className="tabular-nums">
          {partnerConnected && partnerBattery ? `${partnerBattery.level}%` : '—'}
        </span>
        {partnerBattery?.charging && (
          <Zap className="w-3 h-3 text-white/62 shrink-0" strokeWidth={1.6} />
        )}
      </button>

      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65">
          <div className="lg-sheet w-full max-w-sm rounded-[20px] p-6 space-y-4 text-white relative overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 surface-control rounded-[12px] text-[var(--accent)]">
                  <Battery className="w-4 h-4" strokeWidth={1.6} />
                </div>
                <div>
                  <h3 className="text-[15px] font-medium text-white">Device power and sync</h3>
                  <p className="text-[13px] text-white/62">Battery impact on real-time sync</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="p-2 text-white/62 hover:text-white rounded-full hover:bg-white/[0.06] transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>

            <div className="surface-card p-4 rounded-[20px] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-white/62">
                  {partnerIdentity === 'SAKSHAM' ? "Saksham's device" : "Partner's device"}
                </span>
                <span
                  className={`text-[13px] font-medium px-2.5 py-0.5 rounded-full border ${
                    !partnerConnected
                      ? 'bg-[#09090B] text-white/38 border-white/[0.08]'
                      : isCritical
                      ? 'bg-[#1A1215] text-rose-200 border-rose-400/30'
                      : 'bg-[#09090B] text-white/62 border-white/[0.08]'
                  }`}
                >
                  {!partnerConnected
                    ? 'Offline'
                    : isCritical
                    ? 'Low power'
                    : 'Good'}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <div className="flex items-center gap-2">
                  <IconComponent className={`w-5 h-5 ${colors.text}`} strokeWidth={1.6} />
                  <span className="text-[22px] font-medium tabular-nums text-white">
                    {partnerConnected && partnerBattery ? `${partnerBattery.level}%` : 'Not reported'}
                  </span>
                </div>
                <div className="text-right text-[13px] text-white/62">
                  {partnerBattery?.charging ? (
                    <span className="text-white flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5" strokeWidth={1.6} /> Charging
                    </span>
                  ) : partnerBattery?.isLowPowerMode ? (
                    <span className="text-rose-200">Low power mode</span>
                  ) : (
                    <span>On battery</span>
                  )}
                </div>
              </div>

              {partnerBattery && (
                <div className="w-full bg-white/[0.08] h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isCritical ? 'bg-rose-400' : 'bg-white'
                    }`}
                    style={{ width: `${partnerBattery.level}%` }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 p-3.5 rounded-[12px] surface-card text-[13px] text-white/62 leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.6} />
              <p>
                Below 20% or in low power mode, Android and iOS throttle background sockets, which can increase audio sync drift.
              </p>
            </div>

            <div className="surface-card p-4 rounded-[20px] space-y-3">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-white">My device</span>
                <span className="text-white/62 tabular-nums">
                  {myBattery ? `${myBattery.level}%` : 'Auto'}
                </span>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                <div className="flex items-center justify-between text-[13px] text-white/62">
                  <span>Reported battery level</span>
                  <span className="tabular-nums text-white font-medium">{manualLevel}%</span>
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
                  className="liquid-range w-full cursor-pointer h-1.5 rounded-full"
                  aria-label="Set manual battery level"
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const nextLpm = !manualLpm;
                      handleSaveManualBattery(manualLevel, manualCharging, nextLpm);
                    }}
                    className={`flex-1 py-2 px-3 rounded-[12px] text-[13px] font-medium border transition cursor-pointer ${
                      manualLpm
                        ? 'bg-[#1A1215] border-rose-400/30 text-rose-200'
                        : 'surface-control text-white/62 hover:text-white'
                    }`}
                  >
                    {manualLpm ? 'Low power: On' : 'Low power: Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextCharging = !manualCharging;
                      handleSaveManualBattery(manualLevel, nextCharging, manualLpm);
                    }}
                    className={`flex-1 py-2 px-3 rounded-[12px] text-[13px] font-medium border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      manualCharging
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-white'
                        : 'surface-control text-white/62 hover:text-white'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" strokeWidth={1.6} />
                    <span>{manualCharging ? 'Charging' : 'On battery'}</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowDetailModal(false)}
              className="w-full py-3 rounded-full bg-white text-[#09090B] text-[14px] font-medium transition cursor-pointer active:scale-[0.98]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
