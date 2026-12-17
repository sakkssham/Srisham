/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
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
import { RollingNumber, StaggerItem, StaggerList } from '../ui/MotionPrimitives.js';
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

  const partnerOfflineSince =
    slotOfflineSince?.[partnerIdentity] ?? lastActive?.[partnerIdentity] ?? null;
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
      return <span className="text-[13px] text-white/38">Away</span>;
    }

    return (
      <button
        type="button"
        disabled={!isMe}
        onClick={isMe ? () => setShowBatteryPicker((p) => !p) : undefined}
        className={`flex items-center gap-1.5 text-[13px] tabular-nums text-white/62 ${
          isMe ? 'cursor-pointer hover:text-white' : 'cursor-default'
        }`}
      >
        {isCharging ? (
          <BatteryCharging className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
        ) : (
          <Battery className="h-4 w-4" strokeWidth={1.6} />
        )}
        <span>
          <RollingNumber value={level} />%
        </span>
      </button>
    );
  };

  const title = partnerIsConnected ? 'Listening together' : `Waiting for ${partnerName}`;
  const subtitle = partnerIsConnected
    ? 'Both devices are locked in sync'
    : `${partnerName} was last here ${formatTimeAgo(lastActive?.[partnerIdentity])}`;

  const body = (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
      {/* Left column */}
      <StaggerList className="space-y-6">
        <StaggerItem index={0}>
          <div className="surface-flat flex items-end justify-between gap-4 rounded-[20px] p-5">
            <div>
              <span className="type-label block">Sync gap</span>
              <div className="mt-2 flex items-baseline gap-1.5">
                {liveGapMs ? (
                  <>
                    <RollingNumber
                      value={liveGapMs}
                      className="type-hero tabular-nums leading-none"
                      style={{ color: 'var(--accent)' }}
                    />
                    <span className="text-[13px] font-medium text-white/62">ms</span>
                  </>
                ) : (
                  <span className="type-title text-white/62">Standing by</span>
                )}
              </div>
            </div>

            <div className="space-y-1 text-right text-[13px] tabular-nums text-white/50">
              <div>
                Ping <RollingNumber value={Math.round(rtt || 0)} /> ms
              </div>
              <div>
                Offset <RollingNumber value={Math.round(offset || 0)} /> ms
              </div>
            </div>
          </div>
        </StaggerItem>

        <StaggerItem index={1}>
          <div className="surface-flat space-y-3 rounded-[20px] p-5">
            <span className="type-label block">Earphone trim</span>
            <div className="flex items-center justify-between gap-4 pt-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onDelayTrimChange(Math.max(-500, delayTrimMs - 5))}
                aria-label="Decrease earphone trim by 5 milliseconds"
                className="surface-subtle flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white"
              >
                <Minus className="h-4 w-4" strokeWidth={1.6} />
              </motion.button>

              <div className="text-center">
                <div className="text-[17px] font-medium tabular-nums text-white">
                  {delayTrimMs > 0 ? '+' : ''}
                  <RollingNumber value={delayTrimMs} /> ms
                </div>
                <div className="mt-0.5 text-[13px] text-white/50">Bluetooth compensation</div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onDelayTrimChange(Math.min(500, delayTrimMs + 5))}
                aria-label="Increase earphone trim by 5 milliseconds"
                className="surface-subtle flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white"
              >
                <Plus className="h-4 w-4" strokeWidth={1.6} />
              </motion.button>
            </div>
          </div>
        </StaggerItem>

        {playbackDiagnostics && (
          <StaggerItem index={2}>
            <div className="surface-flat space-y-4 rounded-[20px] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label flex items-center gap-2">
                  <Radio className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                  <span>Background playback</span>
                </span>
                <span
                  className="text-[13px] font-medium"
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

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div className="surface-subtle rounded-[12px] p-3">
                  <div className="text-white/50">App mode</div>
                  <div className="mt-0.5 font-medium text-white">
                    {playbackDiagnostics.isStandalonePwa ? 'Installed PWA' : 'Browser tab'}
                  </div>
                </div>
                <div className="surface-subtle rounded-[12px] p-3">
                  <div className="text-white/50">Lock controls</div>
                  <div className="mt-0.5 font-medium text-white">
                    {playbackDiagnostics.mediaSessionSupported ? 'Media Session on' : 'Unsupported'}
                  </div>
                </div>
                <div className="surface-subtle rounded-[12px] p-3">
                  <div className="text-white/50">Audio graph</div>
                  <div className="mt-0.5 font-medium text-white">
                    {playbackDiagnostics.visualEffectsFull ? 'Full (opt-in)' : 'iOS-safe direct'}
                  </div>
                </div>
                <div className="surface-subtle rounded-[12px] p-3">
                  <div className="text-white/50">Wake lock</div>
                  <div className="mt-0.5 font-medium text-white">
                    {playbackDiagnostics.wakeLockActive
                      ? 'Screen awake'
                      : playbackDiagnostics.keepScreenOn
                      ? 'Ready'
                      : 'Off'}
                  </div>
                </div>
              </div>

              <p className="text-[13px] leading-relaxed text-white/62">
                {playbackDiagnostics.isIos
                  ? 'On iPhone, single-track lock-screen playback works best via direct audio; track switches while locked are best-effort in iOS Safari. Spotify Connect plays reliably when locked.'
                  : 'Android Chrome supports background audio and lock-screen controls. Keep SyncTwo installed to your home screen for best reliability.'}
              </p>
            </div>
          </StaggerItem>
        )}
      </StaggerList>

      {/* Right column */}
      <StaggerList className="space-y-6">
        <StaggerItem index={3}>
          <div className="surface-flat space-y-4 rounded-[20px] p-5">
            <div className="flex items-center justify-between">
              <span className="type-label">Listeners</span>
              <button
                type="button"
                onClick={onOpenNames}
                className="min-h-[44px] cursor-pointer px-1 text-[13px] font-medium text-white/62 transition-colors hover:text-white"
              >
                Edit names
              </button>
            </div>

          <div className="divide-y divide-white/8">
            {(
              [
                { id: 'SAKSHAM' as UserIdentity, name: sakshamName, device: 'Android', fallbackBat: 100 },
                { id: 'HER' as UserIdentity, name: herName, device: 'iPhone', fallbackBat: 80 },
              ] as const
            ).map((person) => {
              const online = Boolean(partners[person.id]);
              const isDJ = sessionState.controller === person.id;
              return (
                <div key={person.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${online ? '' : 'opacity-30'}`}
                      style={{
                        backgroundColor:
                          person.id === partnerIdentity && online
                            ? 'var(--accent)'
                            : 'rgba(255,255,255,0.88)',
                      }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-medium text-white">
                          {person.name}
                        </span>
                        {myIdentity === person.id && (
                          <span className="text-[13px] text-white/50">You</span>
                        )}
                        {isDJ && (
                          <span className="text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
                            Host
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[13px] text-white/50">
                        {person.device} ·{' '}
                        {online ? 'Here now' : formatTimeAgoCompact(lastActive?.[person.id], false)}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {!isDJ && (
                      <button
                        type="button"
                        onClick={() => onSelectChoice(person.id)}
                        className="min-h-[44px] cursor-pointer px-1 text-[13px] font-medium text-white/62 hover:text-white"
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
              className="surface-subtle glass-press flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white"
            >
              <Crown className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              <span>Take over as host ({partnerName} offline &gt;30s)</span>
            </button>
          )}

          {showBatteryPicker && (
            <div className="flex items-center gap-2 pt-2">
              {[25, 50, 75, 100].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    onUpdateMyBattery({ level: lvl, charging: myBattery?.charging || false });
                    setShowBatteryPicker(false);
                  }}
                  className="surface-subtle glass-press min-h-[44px] flex-1 cursor-pointer rounded-full py-2 text-[13px] tabular-nums"
                  style={{
                    backgroundColor: myBattery?.level === lvl ? 'var(--accent-soft)' : undefined,
                    borderColor: myBattery?.level === lvl ? 'var(--accent-border)' : undefined,
                    color: 'var(--text-primary)',
                  }}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          )}
        </div>
        </StaggerItem>

        <StaggerItem index={4}>
          <div className="space-y-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={handleCopyInviteLink}
              className="surface-flat flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 rounded-full px-5 py-3.5 text-[15px] font-medium text-white hover:border-white/14"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {copiedLink ? (
                  <Check className="h-4 w-4 shrink-0" strokeWidth={1.8} style={{ color: 'var(--accent)' }} />
                ) : (
                  <LinkIcon className="h-4 w-4 shrink-0 text-white/62" strokeWidth={1.6} />
                )}
                <span className="truncate">
                  {copiedLink
                    ? 'One-time invite link copied'
                    : `Copy 24h invite link for ${partnerName}`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[13px] text-white/50">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.6} />
                Single-use
              </span>
            </motion.button>
            {inviteError && <p className="px-2 text-[13px] text-rose-300">{inviteError}</p>}
          </div>
        </StaggerItem>
      </StaggerList>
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
