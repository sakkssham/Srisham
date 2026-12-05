/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Check,
  Link as LinkIcon,
  Minus,
  Plus,
  ShieldCheck,
  Radio,
  Crown,
} from 'lucide-react';
import type { UserIdentity, SessionState } from '../../lib/session-state.js';
import type { PartnerStatus } from '../../hooks/useSyncConnection.js';
import type { DeviceBatteryInfo } from '../../lib/battery.js';
import type { BackgroundPlaybackDiagnostics } from '../../hooks/useAudioPlayer.js';
import { formatTimeAgo, formatTimeAgoCompact } from '../../lib/time-ago.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from '../ui/LiquidGlassPage.js';
import { apiJson } from '../../lib/api-client.js';

interface TogetherStatusViewProps {
  isOpen: boolean;
  onClose: () => void;
  variant?: 'page' | 'sheet' | 'panel';
  myIdentity: UserIdentity;
  sessionState: SessionState;
  partners: PartnerStatus;
  slotOfflineSince?: Record<UserIdentity, number | null>;
  lastActive?: Record<UserIdentity, number | null>;
  batteries: Record<UserIdentity, DeviceBatteryInfo | null>;
  partnerBattery: DeviceBatteryInfo | null;
  myBattery: DeviceBatteryInfo | null;
  listenerNames: { SAKSHAM: string; HER: string };
  rtt: number;
  offset: number;
  delayTrimMs: number;
  playbackDiagnostics?: BackgroundPlaybackDiagnostics;
  onDelayTrimChange: (val: number) => void;
  onUpdateMyBattery: (battery: Partial<DeviceBatteryInfo>) => void;
  onSelectChoice: (choice: UserIdentity) => void;
  onTakeoverHost?: () => void;
  onOpenNames: () => void;
}

/**
 * Calm Apple Liquid Glass "Together" page for shared sync status,
 * earphone latency trim, device battery, one-time invite link,
 * host takeover, and lock-screen background playback diagnostics.
 */
export const TogetherStatusView: React.FC<TogetherStatusViewProps> = ({
  isOpen,
  onClose,
  variant = 'page',
  myIdentity,
  sessionState,
  partners,
  slotOfflineSince,
  lastActive,
  batteries,
  partnerBattery,
  myBattery,
  listenerNames,
  rtt,
  offset,
  delayTrimMs,
  playbackDiagnostics,
  onDelayTrimChange,
  onUpdateMyBattery,
  onSelectChoice,
  onTakeoverHost,
  onOpenNames,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [showBatteryPicker, setShowBatteryPicker] = useState(false);

  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerIsConnected = Boolean(partners[partnerIdentity]);
  const sakshamName = listenerNames.SAKSHAM || 'Him';
  const herName = listenerNames.HER || 'Her';
  const partnerName = partnerIdentity === 'HER' ? herName : sakshamName;
  const liveGapMs = partnerIsConnected ? (rtt ? rtt / 2 : 8.5).toFixed(1) : null;

  // Allow host takeover when current host is partner and partner has been offline >= 30s
  const partnerOfflineSince = slotOfflineSince?.[partnerIdentity] ?? lastActive?.[partnerIdentity] ?? null;
  const canTakeoverHost =
    sessionState.controller === partnerIdentity &&
    !partnerIsConnected &&
    partnerOfflineSince !== null &&
    Date.now() - partnerOfflineSince >= 30_000;

  const handleCopyInviteLink = async () => {
    setInviteError(null);
    try {
      const { ok, data } = await apiJson('/api/rooms/invite', {
        method: 'POST',
        body: JSON.stringify({ targetSlot: partnerIdentity }),
      });
      if (!ok || !data.inviteToken) {
        setInviteError(data.error || 'Could not generate invite link');
        return;
      }
      const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(data.inviteToken)}`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      setInviteError('Could not copy invite link');
    }
  };

  const renderBattery = (identity: UserIdentity, fallbackLevel: number) => {
    const isMe = identity === myIdentity;
    const isOnline = Boolean(partners[identity]);
    const bat = batteries[identity] || (isMe ? myBattery : partnerBattery);
    const isStale = bat?.updatedAt ? Date.now() - bat.updatedAt > 24 * 60 * 60 * 1000 : false;
    const level =
      bat && typeof bat.level === 'number' && !isStale ? bat.level : isOnline ? fallbackLevel : null;
    const isCharging = bat?.charging;

    if (level === null) {
      return <span className="text-[12px] text-white/38">Away</span>;
    }

    return (
      <button
        type="button"
        disabled={!isMe}
        onClick={isMe ? () => setShowBatteryPicker((p) => !p) : undefined}
        className={`flex items-center gap-1.5 text-[12px] tabular-nums text-white/64 ${
          isMe ? 'hover:text-white/94 cursor-pointer' : 'cursor-default'
        }`}
      >
        {isCharging ? (
          <BatteryCharging className="w-3.5 h-3.5 stroke-[1.75]" style={{ color: 'var(--accent)' }} />
        ) : (
          <Battery className="w-3.5 h-3.5 stroke-[1.75]" />
        )}
        <span>{level}%</span>
      </button>
    );
  };

  const title = partnerIsConnected ? 'Listening together' : `Waiting for ${partnerName}`;
  const subtitle = partnerIsConnected
    ? 'Both devices are locked in sync'
    : `${partnerName} was last here ${formatTimeAgo(lastActive?.[partnerIdentity])}`;

  const body = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 pt-1 pb-2">
      {/* Left Column: Sync Gap + Earphone Trim + Background Playback Check */}
      <div className="space-y-5">
        <div className="liquid-glass-inner p-5 rounded-[24px] flex items-end justify-between gap-4">
          <div>
            <span className="type-micro block">Sync Gap</span>
            <div className="mt-2 flex items-baseline gap-1.5">
              {liveGapMs ? (
                <>
                  <span
                    className="type-display text-[38px] tabular-nums leading-none"
                    style={{ color: 'var(--accent)' }}
                  >
                    {liveGapMs}
                  </span>
                  <span className="text-[12px] font-medium text-white/54">ms</span>
                </>
              ) : (
                <span className="type-display text-[28px] text-white/54 leading-none">
                  Standing by
                </span>
              )}
            </div>
          </div>

          <div className="text-right text-[12px] tabular-nums text-white/50 space-y-0.5">
            <div>Ping {Math.round(rtt || 0)} ms</div>
            <div>Offset {Math.round(offset || 0)} ms</div>
          </div>
        </div>

        <div className="liquid-glass-inner p-5 rounded-[24px] space-y-3">
          <span className="type-micro block">Earphone Trim</span>
          <div className="flex items-center justify-between gap-4 pt-1">
            <button
              type="button"
              onClick={() => onDelayTrimChange(Math.max(-500, delayTrimMs - 5))}
              aria-label="Decrease earphone trim by 5 milliseconds"
              className="liquid-glass-inner glass-press w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-white/88 cursor-pointer"
            >
              <Minus className="w-4 h-4 stroke-[1.75]" />
            </button>

            <div className="text-center">
              <div className="text-[16px] font-medium tabular-nums text-white/94">
                {delayTrimMs > 0 ? `+${delayTrimMs}` : delayTrimMs} ms
              </div>
              <div className="text-[11px] text-white/48 mt-0.5">Bluetooth compensation</div>
            </div>

            <button
              type="button"
              onClick={() => onDelayTrimChange(Math.min(500, delayTrimMs + 5))}
              aria-label="Increase earphone trim by 5 milliseconds"
              className="liquid-glass-inner glass-press w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-white/88 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[1.75]" />
            </button>
          </div>
        </div>

        {/* Phase 4: Background Playback Check diagnostics */}
        {playbackDiagnostics && (
          <div className="liquid-glass-inner p-5 rounded-[24px] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="type-micro flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Background Playback Check</span>
              </span>
              <span
                className="text-[11px] font-medium"
                style={{
                  color:
                    playbackDiagnostics.sourceMode === 'spotify'
                      ? '#34d399'
                      : 'var(--accent)',
                }}
              >
                {playbackDiagnostics.lockScreenReliability}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="p-2.5 rounded-[14px] bg-white/[0.03]">
                <div className="text-white/48 text-[11px]">App Mode</div>
                <div className="text-white/90 font-medium mt-0.5">
                  {playbackDiagnostics.isStandalonePwa ? 'Installed PWA' : 'Browser Tab'}
                </div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-white/[0.03]">
                <div className="text-white/48 text-[11px]">Lock Controls</div>
                <div className="text-white/90 font-medium mt-0.5">
                  {playbackDiagnostics.mediaSessionSupported ? 'Media Session On' : 'Unsupported'}
                </div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-white/[0.03]">
                <div className="text-white/48 text-[11px]">Audio Graph</div>
                <div className="text-white/90 font-medium mt-0.5">
                  {playbackDiagnostics.visualEffectsFull ? 'Full (Opt-in)' : 'iOS-Safe Direct'}
                </div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-white/[0.03]">
                <div className="text-white/48 text-[11px]">Wake Lock</div>
                <div className="text-white/90 font-medium mt-0.5">
                  {playbackDiagnostics.wakeLockActive
                    ? 'Screen Awake'
                    : playbackDiagnostics.keepScreenOn
                    ? 'Ready'
                    : 'Off'}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-white/52 leading-relaxed">
              {playbackDiagnostics.isIos
                ? 'On iPhone, single-track lock-screen playback works best via direct audio; track switches while locked are best-effort in iOS Safari. Spotify Connect plays reliably when locked.'
                : 'Android Chrome supports background audio and lock-screen controls. Keep SyncTwo installed to your home screen for best reliability.'}
            </p>
          </div>
        )}
      </div>

      {/* Right Column: Listeners + Host Takeover + One-Time Invite Link */}
      <div className="space-y-5">
        <div className="liquid-glass-inner p-5 rounded-[24px] space-y-4">
          <div className="flex items-center justify-between">
            <span className="type-micro">Listeners</span>
            <button
              type="button"
              onClick={onOpenNames}
              className="text-[12px] font-medium text-white/64 hover:text-white/94 cursor-pointer transition-colors"
            >
              Edit names
            </button>
          </div>

          <div className="space-y-4">
            {(
              [
                { id: 'SAKSHAM' as UserIdentity, name: sakshamName, device: 'Android', fallbackBat: 100 },
                { id: 'HER' as UserIdentity, name: herName, device: 'iPhone', fallbackBat: 80 },
              ] as const
            ).map((person) => {
              const online = Boolean(partners[person.id]);
              const isDJ = sessionState.controller === person.id;
              return (
                <div key={person.id} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${online ? '' : 'opacity-30'}`}
                      style={{
                        backgroundColor:
                          person.id === partnerIdentity && online ? 'var(--accent)' : 'rgba(255,255,255,0.88)',
                        boxShadow: online ? '0 0 10px var(--glow)' : 'none',
                      }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-medium text-white/94 truncate">
                          {person.name}
                        </span>
                        {myIdentity === person.id && (
                          <span className="text-[11px] text-white/48">You</span>
                        )}
                        {isDJ && (
                          <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                            Host
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-white/50 mt-0.5">
                        {person.device} ·{' '}
                        {online ? 'Here now' : formatTimeAgoCompact(lastActive?.[person.id], false)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {!isDJ && (
                      <button
                        type="button"
                        onClick={() => onSelectChoice(person.id)}
                        className="text-[11px] font-medium text-white/58 hover:text-white/92 cursor-pointer"
                      >
                        Vote host
                      </button>
                    )}
                    {renderBattery(person.id, person.fallbackBat)}
                  </div>
                </div>
              );
            })}
          </div>

          {canTakeoverHost && onTakeoverHost && (
            <button
              type="button"
              onClick={onTakeoverHost}
              className="liquid-glass-inner glass-press w-full py-2.5 px-4 min-h-[42px] rounded-full text-[12px] font-medium text-white/92 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Take over as host ({partnerName} offline &gt;30s)</span>
            </button>
          )}

          {showBatteryPicker && (
            <div className="pt-2 flex items-center gap-1.5">
              {[25, 50, 75, 100].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    onUpdateMyBattery({ level: lvl, charging: myBattery?.charging || false });
                    setShowBatteryPicker(false);
                  }}
                  className="liquid-glass-inner glass-press flex-1 py-2 rounded-full text-[12px] tabular-nums cursor-pointer"
                  style={{
                    background:
                      myBattery?.level === lvl
                        ? 'color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12))'
                        : undefined,
                    color: 'var(--text-primary)',
                  }}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="liquid-glass-inner glass-press w-full py-4 px-5 min-h-[52px] rounded-full flex items-center justify-between text-[13px] font-medium text-white/90 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {copiedLink ? (
                <Check className="w-4 h-4 stroke-[2]" style={{ color: 'var(--accent)' }} />
              ) : (
                <LinkIcon className="w-4 h-4 stroke-[1.75] text-white/64" />
              )}
              <span>
                {copiedLink
                  ? 'One-time invite link copied'
                  : `Copy 24h invite link for ${partnerName}`}
              </span>
            </span>
            <span className="text-[11px] text-white/44 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Single-use
            </span>
          </button>
          {inviteError && <p className="text-[12px] text-rose-300 px-2">{inviteError}</p>}
        </div>
      </div>
    </div>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage title={title} subtitle={subtitle}>
        {body}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      variant={variant}
    >
      {body}
    </LiquidGlassSheet>
  );
};
