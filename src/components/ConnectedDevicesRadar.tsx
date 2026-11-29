/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { PartnerStatus } from '../hooks/useSyncConnection.js';
import { DeviceBatteryInfo } from '../lib/battery.js';
import {
  Smartphone,
  CheckCircle2,
  Zap,
  Crown,
  Share2,
  Check,
  Radio,
  Sparkles,
} from 'lucide-react';

interface ConnectedDevicesRadarProps {
  myIdentity: UserIdentity;
  partners: PartnerStatus;
  activeController: UserIdentity | null;
  batteries: Record<UserIdentity, DeviceBatteryInfo | null>;
  pairingSecret: string;
}

export const ConnectedDevicesRadar: React.FC<ConnectedDevicesRadarProps> = ({
  myIdentity,
  partners,
  activeController,
  batteries,
  pairingSecret,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const himOnline = Boolean(partners.SAKSHAM);
  const herOnline = Boolean(partners.HER);
  const bothOnline = himOnline && herOnline;

  const currentDJ = activeController || 'SAKSHAM';

  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerIsOnline = partnerIdentity === 'HER' ? herOnline : himOnline;

  const handleCopyPartnerLink = () => {
    const origin = window.location.origin;
    const targetParam = partnerIdentity === 'HER' ? 'her' : 'him';
    const shareUrl = `${origin}/?device=${targetParam}&secret=${encodeURIComponent(pairingSecret)}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="w-full liquid-glass-card rounded-[28px] p-4 sm:p-5 shadow-2xl space-y-3.5 relative overflow-hidden">
      <div className="specular-glint" />

      {/* Header & Status Indicator */}
      <div className="flex items-center justify-between relative z-10">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-emerald-300" />
          <span className="text-xs font-bold uppercase tracking-wider text-white/80">
            Connected Devices
          </span>
        </div>

        {bothOnline ? (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass-pill border border-emerald-400/40 text-emerald-300 text-[11px] font-semibold animate-pulse">
            <Sparkles className="w-3 h-3 text-emerald-300" />
            <span>Both Active • In Sync</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass-pill border border-white/10 text-white/70 text-[11px] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
            <span>1 / 2 Devices Connected</span>
          </div>
        )}
      </div>

      {/* The Two Devices Grid: HIM & HER */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 relative z-10">
        {/* HIM Card (Saksham's Android) */}
        <div
          className={`relative p-3.5 rounded-2xl border transition-all duration-200 ${
            himOnline
              ? 'bg-emerald-500/15 border-emerald-400/40 shadow-lg shadow-emerald-500/10 backdrop-blur-md'
              : 'bg-white/[0.03] border-white/10 opacity-60 backdrop-blur-md'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className={`w-4 h-4 ${himOnline ? 'text-emerald-300' : 'text-white/40'}`} />
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1">
                  <span>HIM</span>
                  {currentDJ === 'SAKSHAM' && (
                    <Crown className="w-3 h-3 text-emerald-300 fill-current" />
                  )}
                  {myIdentity === 'SAKSHAM' && (
                    <span className="text-[9px] text-white/50 font-normal">(You)</span>
                  )}
                </div>
                <div className="text-[10px] text-white/60">Saksham (Android)</div>
              </div>
            </div>

            {/* Online / Offline Indicator */}
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  himOnline ? 'bg-emerald-400 shadow-sm shadow-emerald-400 animate-pulse' : 'bg-neutral-600'
                }`}
              />
              <span className={`text-[10px] font-semibold ${himOnline ? 'text-emerald-300' : 'text-white/40'}`}>
                {himOnline ? 'Active' : 'Offline'}
              </span>
            </div>
          </div>

          {/* Telemetry snippet: Role & Battery */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[10px]">
            <span className="text-white/60">
              {himOnline ? (
                currentDJ === 'SAKSHAM' ? (
                  <span className="text-emerald-300 font-bold flex items-center gap-0.5">
                    <Crown className="w-2.5 h-2.5 fill-current" /> Player (DJ)
                  </span>
                ) : (
                  <span className="text-white/80 font-medium">Listening in Sync</span>
                )
              ) : (
                'Offline'
              )}
            </span>
            <span className="font-mono text-white/90">
              {batteries.SAKSHAM ? (
                <span className="flex items-center gap-0.5">
                  {batteries.SAKSHAM.charging && <Zap className="w-2.5 h-2.5 text-cyan-300 fill-current" />}
                  {batteries.SAKSHAM.level}%
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>

        {/* HER Card (Her iPhone) */}
        <div
          className={`relative p-3.5 rounded-2xl border transition-all duration-200 ${
            herOnline
              ? 'bg-emerald-500/15 border-emerald-400/40 shadow-lg shadow-emerald-500/10 backdrop-blur-md'
              : 'bg-white/[0.03] border-white/10 opacity-60 backdrop-blur-md'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className={`w-4 h-4 ${herOnline ? 'text-emerald-300' : 'text-white/40'}`} />
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1">
                  <span>HER</span>
                  {currentDJ === 'HER' && (
                    <Crown className="w-3 h-3 text-emerald-300 fill-current" />
                  )}
                  {myIdentity === 'HER' && (
                    <span className="text-[9px] text-white/50 font-normal">(You)</span>
                  )}
                </div>
                <div className="text-[10px] text-white/60">Her (iPhone)</div>
              </div>
            </div>

            {/* Online / Offline Indicator */}
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  herOnline ? 'bg-emerald-400 shadow-sm shadow-emerald-400 animate-pulse' : 'bg-neutral-600'
                }`}
              />
              <span className={`text-[10px] font-semibold ${herOnline ? 'text-emerald-300' : 'text-white/40'}`}>
                {herOnline ? 'Active' : 'Offline'}
              </span>
            </div>
          </div>

          {/* Telemetry snippet: Role & Battery */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[10px]">
            <span className="text-white/60">
              {herOnline ? (
                currentDJ === 'HER' ? (
                  <span className="text-emerald-300 font-bold flex items-center gap-0.5">
                    <Crown className="w-2.5 h-2.5 fill-current" /> Player (DJ)
                  </span>
                ) : (
                  <span className="text-white/80 font-medium">Listening in Sync</span>
                )
              ) : (
                'Offline'
              )}
            </span>
            <span className="font-mono text-white/90">
              {batteries.HER ? (
                <span className="flex items-center gap-0.5">
                  {batteries.HER.charging && <Zap className="w-2.5 h-2.5 text-cyan-300 fill-current" />}
                  {batteries.HER.level}%
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>
      </div>

      {/* If partner device is offline, offer a 1-tap invite link copy so they can join immediately */}
      {!partnerIsOnline && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-white/[0.04] border border-white/10 text-xs backdrop-blur-md relative z-10">
          <span className="text-white/60 text-[11px] truncate">
            {partnerIdentity === 'HER' ? "Her iPhone" : "Saksham's Android"} is not connected yet
          </span>
          <button
            type="button"
            onClick={handleCopyPartnerLink}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl liquid-glass-pill border border-emerald-400/40 text-emerald-300 text-[11px] font-semibold transition shrink-0 active:scale-95 cursor-pointer hover:bg-emerald-500/20"
          >
            {copiedLink ? (
              <>
                <Check className="w-3 h-3 text-emerald-300" />
                <span>Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="w-3 h-3 text-emerald-300" />
                <span>Copy 1-Tap Link for {partnerIdentity === 'HER' ? 'Her' : 'Saksham'}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
