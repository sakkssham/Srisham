/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import {
  KeyRound,
  ArrowRight,
  Disc3,
  RefreshCw,
  Copy,
  Check,
  Link as LinkIcon,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  evaluateRoomCodeStrength,
  generateRoomCode,
} from '../lib/room-codes.js';
import { apiJson, setInMemorySessionToken } from '../lib/api-client.js';

export interface RoomSessionInfo {
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  spotifyEnabled: boolean;
  listenerNames?: { SAKSHAM: string; HER: string };
}

interface SetupModalProps {
  onComplete: (session: RoomSessionInfo) => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({ onComplete }) => {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [selectedSlot, setSelectedSlot] = useState<UserIdentity>('SAKSHAM');
  const [joinCode, setJoinCode] = useState<string>('');
  const [createCodeMode, setCreateCodeMode] = useState<'generated' | 'custom'>('generated');
  const [generatedCode, setGeneratedCode] = useState<string>(() => generateRoomCode(4));
  const [customCode, setCustomCode] = useState<string>('');
  const [inviteKey, setInviteKey] = useState<string>('');
  const [requiresInviteKey, setRequiresInviteKey] = useState<boolean>(false);

  const [slotConflict, setSlotConflict] = useState<{ slot: UserIdentity; existingDeviceName: string } | null>(null);
  const [createdRoomResult, setCreatedRoomResult] = useState<{
    session: RoomSessionInfo;
    roomCode: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isExchangingInvite, setIsExchangingInvite] = useState<boolean>(false);

  const activeCreateCode = createCodeMode === 'generated' ? generatedCode : customCode;
  const strength = useMemo(() => evaluateRoomCodeStrength(activeCreateCode), [activeCreateCode]);

  // Fetch non-secret server creation config
  useEffect(() => {
    apiJson<{ requiresInviteKey?: boolean }>('/api/rooms/config')
      .then(({ ok, data }) => {
        if (ok && typeof data.requiresInviteKey === 'boolean') {
          setRequiresInviteKey(data.requiresInviteKey);
        }
      })
      .catch(() => {});
  }, []);

  // Exchange single-use ?invite=<token> automatically and clean the URL immediately
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('invite');
    if (!inviteToken) return;

    window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    setIsExchangingInvite(true);
    setError(null);

    apiJson('/api/rooms/invite/exchange', {
      method: 'POST',
      body: JSON.stringify({ token: inviteToken }),
    })
      .then(({ ok, data }) => {
        if (ok && data.success) {
          if (data.sessionToken) setInMemorySessionToken(data.sessionToken);
          onComplete({
            roomId: data.roomId,
            slot: data.slot,
            deviceId: data.deviceId,
            spotifyEnabled: Boolean(data.spotifyEnabled),
            listenerNames: data.listenerNames,
          });
        } else {
          setError(data.error || 'This invite link is invalid or has already been used.');
        }
      })
      .catch(() => {
        setError('Could not reach server to verify invite link.');
      })
      .finally(() => {
        setIsExchangingInvite(false);
      });
  }, [onComplete]);

  const handleJoinSubmit = async (e?: React.FormEvent, replaceDevice = false) => {
    e?.preventDefault();
    const trimmed = joinCode.trim();
    if (trimmed.length < 4) {
      setError('Enter your room code to join.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const { ok, status, data } = await apiJson('/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          code: trimmed,
          slot: selectedSlot,
          replaceDevice,
        }),
      });

      if (status === 409 && data.code === 'SLOT_OCCUPIED') {
        setSlotConflict({
          slot: data.slot || selectedSlot,
          existingDeviceName: data.existingDeviceName || 'Another device',
        });
        setIsSubmitting(false);
        return;
      }

      if (!ok || !data.success) {
        setError(data.error || 'Could not join room');
        setIsSubmitting(false);
        return;
      }

      setSlotConflict(null);
      if (data.sessionToken) setInMemorySessionToken(data.sessionToken);
      onComplete({
        roomId: data.roomId,
        slot: data.slot,
        deviceId: data.deviceId,
        spotifyEnabled: Boolean(data.spotifyEnabled),
        listenerNames: data.listenerNames,
      });
    } catch {
      setError('Network error connecting to SyncTwo server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.valid) {
      setError(strength.reason || 'Choose a stronger room code.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const { ok, data } = await apiJson('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          slot: selectedSlot,
          customCode: activeCreateCode.trim(),
          inviteKey: inviteKey.trim() || undefined,
        }),
      });

      if (!ok || !data.success) {
        setError(data.error || 'Could not create room');
        setIsSubmitting(false);
        return;
      }

      if (data.sessionToken) setInMemorySessionToken(data.sessionToken);
      setCreatedRoomResult({
        roomCode: data.roomCode,
        session: {
          roomId: data.roomId,
          slot: data.slot,
          deviceId: data.deviceId,
          spotifyEnabled: Boolean(data.spotifyEnabled),
          listenerNames: data.listenerNames,
        },
      });
    } catch {
      setError('Network error connecting to SyncTwo server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCreatedCode = () => {
    if (!createdRoomResult) return;
    navigator.clipboard.writeText(createdRoomResult.roomCode).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2200);
    });
  };

  const handleCopyOneTimeInvite = async () => {
    if (!createdRoomResult) return;
    const partnerSlot: UserIdentity = createdRoomResult.session.slot === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    const { ok, data } = await apiJson('/api/rooms/invite', {
      method: 'POST',
      body: JSON.stringify({ targetSlot: partnerSlot }),
    });
    if (ok && data.inviteToken) {
      const url = `${window.location.origin}/?invite=${encodeURIComponent(data.inviteToken)}`;
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2400);
    }
  };

  const strengthColor =
    strength.score >= 3 ? '#34d399' : strength.score === 2 ? '#fbbf24' : '#fb7185';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#050506] overflow-y-auto">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 30% 25%, rgba(216, 167, 167, 0.16) 0%, transparent 65%), radial-gradient(55% 45% at 75% 75%, rgba(139, 124, 168, 0.14) 0%, transparent 65%)',
        }}
      />

      <div className="liquid-glass-surface liquid-glass-refract w-full max-w-[448px] rounded-[32px] p-6 sm:p-8 space-y-6 text-white/94 relative overflow-hidden page-transition-in">
        {/* Header */}
        <div className="text-center space-y-2 relative z-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full liquid-glass-inner mb-1">
            <Disc3 className="w-6 h-6 stroke-[1.6]" style={{ color: 'var(--accent)' }} />
          </div>
          <h1 className="type-display text-[30px] leading-tight">Srisham</h1>
          <p className="type-caption">Private synchronized listening room for two</p>
        </div>

        {isExchangingInvite ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-[14px] font-medium text-white/88">Opening your private invite…</p>
            <p className="text-[12px] text-white/52">Verifying one-time room pass</p>
          </div>
        ) : createdRoomResult ? (
          /* One-time Room Code Confirmation View */
          <div className="space-y-5 relative z-10">
            <div className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
              <div className="flex items-center gap-2 text-[12px] font-medium text-emerald-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Your private room is ready</span>
              </div>
              <p className="text-[12px] text-white/62 leading-relaxed">
                Save this room code or send a one-time invite link to your partner. You can reveal or rotate the code anytime in Settings.
              </p>

              <div className="p-3.5 rounded-[16px] bg-black/35 font-mono text-[14px] text-center text-white/94 tracking-wide select-all break-all">
                {createdRoomResult.roomCode}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyCreatedCode}
                  className="liquid-glass-inner glass-press py-2.5 px-3 min-h-[44px] rounded-full text-[12px] font-medium text-white/90 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy code'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyOneTimeInvite}
                  className="liquid-glass-inner glass-press py-2.5 px-3 min-h-[44px] rounded-full text-[12px] font-medium text-white/90 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <LinkIcon className="w-3.5 h-3.5" />}
                  <span>{copiedInvite ? 'Link copied' : 'Invite link'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onComplete(createdRoomResult.session)}
              className="glass-press w-full py-3.5 px-6 min-h-[48px] rounded-full font-medium text-[14px] flex items-center justify-center gap-2 cursor-pointer"
              style={{
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                color: 'var(--accent-ink)',
                boxShadow: '0 10px 28px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
              }}
            >
              <span>Enter Room</span>
              <ArrowRight className="w-4 h-4 stroke-[2]" />
            </button>
          </div>
        ) : (
          <div className="space-y-5 relative z-10">
            {/* Segmented Mode Toggle */}
            <div className="liquid-glass-inner grid grid-cols-2 gap-1 p-1 rounded-full">
              {(
                [
                  { id: 'join', label: 'Join with code' },
                  { id: 'create', label: 'Create a room' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setError(null);
                      setSlotConflict(null);
                    }}
                    className="glass-press py-2.5 min-h-[40px] rounded-full text-[12px] font-medium transition-all cursor-pointer"
                    style={{
                      background: active
                        ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, color-mix(in srgb, var(--accent-soft) 65%, rgba(255,255,255,0.08)) 100%)'
                        : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Slot Selection */}
            <div className="space-y-2">
              <label className="type-micro block">1. Pick your seat</label>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    { id: 'SAKSHAM' as UserIdentity, label: 'Him', caption: 'Android / Chrome' },
                    { id: 'HER' as UserIdentity, label: 'Her', caption: 'iPhone / Safari' },
                  ] as const
                ).map((item) => {
                  const selected = selectedSlot === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedSlot(item.id);
                        setSlotConflict(null);
                        setError(null);
                      }}
                      className="liquid-glass-inner glass-press py-3.5 px-3 rounded-[22px] text-center flex flex-col items-center gap-0.5 min-h-[68px] cursor-pointer"
                      style={{
                        background: selected
                          ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 80%, rgba(255,255,255,0.16)) 0%, color-mix(in srgb, var(--accent-soft) 38%, rgba(255,255,255,0.05)) 100%)'
                          : undefined,
                      }}
                    >
                      <span className="text-[14px] font-semibold tracking-wide text-white/94">{item.label}</span>
                      <span className="text-[11px] text-white/54">{item.caption}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode === 'join' ? (
              <form onSubmit={(e) => handleJoinSubmit(e, false)} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="join-room-code" className="type-micro flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-white/50" />
                    <span>2. Room Code</span>
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      setSlotConflict(null);
                      setError(null);
                    }}
                    placeholder="e.g. maple-orbit-velvet-harbor"
                    className="liquid-glass-inner w-full px-4 py-3 min-h-[46px] rounded-[18px] font-mono text-[13px] text-white/94 placeholder:text-white/38 transition"
                    autoComplete="off"
                    spellCheck="false"
                  />
                </div>

                {slotConflict && (
                  <div className="liquid-glass-inner p-3.5 rounded-[18px] space-y-3 border border-amber-300/20">
                    <div className="flex items-start gap-2 text-[12px] text-amber-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        This seat is paired with <strong>{slotConflict.existingDeviceName}</strong>. Replace that device?
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSlotConflict(null)}
                        className="liquid-glass-inner glass-press flex-1 py-2.5 min-h-[40px] rounded-full text-[12px] text-white/75 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleJoinSubmit(undefined, true)}
                        className="glass-press flex-1 py-2.5 min-h-[40px] rounded-full text-[12px] font-medium cursor-pointer"
                        style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                      >
                        Replace device
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <div role="alert" className="px-4 py-3 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || joinCode.trim().length < 4}
                  className="glass-press w-full py-3.5 px-6 min-h-[48px] rounded-full font-medium text-[14px] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                  style={{
                    background:
                      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                    color: 'var(--accent-ink)',
                    boxShadow: '0 10px 28px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
                  }}
                >
                  <span>{isSubmitting ? 'Joining room…' : 'Join Private Room'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4 stroke-[2]" />}
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                {requiresInviteKey && (
                  <div className="space-y-1.5">
                    <label htmlFor="create-invite-key" className="type-micro block">
                      Server Invite Key
                    </label>
                    <input
                      id="create-invite-key"
                      type="password"
                      value={inviteKey}
                      onChange={(e) => {
                        setInviteKey(e.target.value);
                        setError(null);
                      }}
                      placeholder="Required by server host"
                      className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] text-[13px] text-white/94 placeholder:text-white/38"
                    />
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="type-micro">2. Choose Room Code</label>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateCodeMode((prev) => (prev === 'generated' ? 'custom' : 'generated'));
                        setError(null);
                      }}
                      className="text-[11px] font-medium cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      {createCodeMode === 'generated' ? 'Use custom code' : 'Use 4-word code'}
                    </button>
                  </div>

                  {createCodeMode === 'generated' ? (
                    <div className="liquid-glass-inner px-3.5 py-2.5 rounded-[18px] flex items-center justify-between gap-2">
                      <span className="font-mono text-[13px] text-white/94 truncate select-all">
                        {generatedCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setGeneratedCode(generateRoomCode(4))}
                        aria-label="Generate another 4-word room code"
                        className="liquid-glass-inner glass-press w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-white cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={customCode}
                      onChange={(e) => {
                        setCustomCode(e.target.value);
                        setError(null);
                      }}
                      placeholder="At least 16 chars or 4+ words"
                      className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] font-mono text-[13px] text-white/94 placeholder:text-white/38"
                      autoComplete="off"
                      spellCheck="false"
                    />
                  )}

                  {/* Strength Meter */}
                  <div className="space-y-1">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="h-1 rounded-full transition-colors duration-200"
                          style={{
                            backgroundColor:
                              strength.score >= step ? strengthColor : 'rgba(255,255,255,0.10)',
                          }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: strengthColor }}>{strength.label}</span>
                      <span className="text-white/48">
                        {strength.reason || 'Permanent room · changeable anytime'}
                      </span>
                    </div>
                  </div>
                </div>

                {error && (
                  <div role="alert" className="px-4 py-3 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || !strength.valid || (requiresInviteKey && !inviteKey.trim())}
                  className="glass-press w-full py-3.5 px-6 min-h-[48px] rounded-full font-medium text-[14px] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                  style={{
                    background:
                      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                    color: 'var(--accent-ink)',
                    boxShadow: '0 10px 28px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
                  }}
                >
                  <span>{isSubmitting ? 'Creating room…' : 'Create Private Room'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4 stroke-[2]" />}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
