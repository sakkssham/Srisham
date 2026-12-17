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
    <div className="w-full surface-card rounded-[20px] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
          <span className="text-[14px] font-medium text-white">Connected devices</span>
        </div>

        <span className="text-[13px] text-white/62">
          {bothOnline ? 'Both connected' : '1 of 2 connected'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div
          className={`p-3.5 rounded-[12px] border transition ${
            himOnline
              ? 'bg-[#09090B] border-white/[0.14]'
              : 'bg-[#09090B] border-white/[0.08] opacity-60'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone
                className={`w-4 h-4 shrink-0 ${himOnline ? 'text-[var(--accent)]' : 'text-white/38'}`}
                strokeWidth={1.6}
              />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-white flex items-center gap-1 truncate">
                  <span>Saksham</span>
                  {currentDJ === 'SAKSHAM' && (
                    <Crown className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.6} />
                  )}
                </div>
                <div className="text-[13px] text-white/38 truncate">
                  {myIdentity === 'SAKSHAM' ? 'You · Android' : 'Android'}
                </div>
              </div>
            </div>

            <span className={`text-[13px] shrink-0 ${himOnline ? 'text-white' : 'text-white/38'}`}>
              {himOnline ? 'Active' : 'Offline'}
            </span>
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-[13px]">
            <span className="text-white/62">
              {himOnline ? (currentDJ === 'SAKSHAM' ? 'Controlling' : 'Listening') : 'Offline'}
            </span>
            <span className="tabular-nums text-white">
              {batteries.SAKSHAM ? (
                <span className="flex items-center gap-0.5">
                  {batteries.SAKSHAM.charging && <Zap className="w-3 h-3 text-white/62" strokeWidth={1.6} />}
                  {batteries.SAKSHAM.level}%
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>

        <div
          className={`p-3.5 rounded-[12px] border transition ${
            herOnline
              ? 'bg-[#09090B] border-white/[0.14]'
              : 'bg-[#09090B] border-white/[0.08] opacity-60'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone
                className={`w-4 h-4 shrink-0 ${herOnline ? 'text-[var(--accent)]' : 'text-white/38'}`}
                strokeWidth={1.6}
              />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-white flex items-center gap-1 truncate">
                  <span>Partner</span>
                  {currentDJ === 'HER' && (
                    <Crown className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.6} />
                  )}
                </div>
                <div className="text-[13px] text-white/38 truncate">
                  {myIdentity === 'HER' ? 'You · iPhone' : 'iPhone'}
                </div>
              </div>
            </div>

            <span className={`text-[13px] shrink-0 ${herOnline ? 'text-white' : 'text-white/38'}`}>
              {herOnline ? 'Active' : 'Offline'}
            </span>
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-[13px]">
            <span className="text-white/62">
              {herOnline ? (currentDJ === 'HER' ? 'Controlling' : 'Listening') : 'Offline'}
            </span>
            <span className="tabular-nums text-white">
              {batteries.HER ? (
                <span className="flex items-center gap-0.5">
                  {batteries.HER.charging && <Zap className="w-3 h-3 text-white/62" strokeWidth={1.6} />}
                  {batteries.HER.level}%
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>
      </div>

      {!partnerIsOnline && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-[12px] bg-[#09090B] border border-white/[0.08] text-[13px]">
          <span className="text-white/62 truncate">
            {partnerIdentity === 'HER' ? 'Partner' : 'Saksham'} is not connected yet
          </span>
          <button
            type="button"
            onClick={handleCopyPartnerLink}
            className="surface-control flex items-center gap-1.5 px-3 py-1.5 rounded-full text-white text-[13px] font-medium transition shrink-0 active:scale-95 cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                <span>Copy invite link</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
