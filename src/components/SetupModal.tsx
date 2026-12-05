/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import type { User } from 'firebase/auth';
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
  LogOut,
  Sparkles,
} from 'lucide-react';
import {
  evaluateRoomCodeStrength,
  generateRoomCode,
} from '../lib/room-codes.js';
import { apiJson, setInMemorySessionToken } from '../lib/api-client.js';
import {
  connectRoomSyncBridge,
  createPermanentRoom,
  joinPermanentRoomByCode,
  PermanentRoomDoc,
  resolveMemberSlot,
} from '../lib/firestore-rooms.js';

export interface RoomSessionInfo {
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  spotifyEnabled: boolean;
  listenerNames?: { SAKSHAM: string; HER: string };
  roomCode?: string;
}

interface SetupModalProps {
  firebaseUser: User | null;
  savedRooms: PermanentRoomDoc[];
  loadingSavedRooms: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onRejoinSavedRoom: (room: PermanentRoomDoc) => Promise<void>;
  onComplete: (session: RoomSessionInfo, permanentRoom?: PermanentRoomDoc) => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({
  firebaseUser,
  savedRooms,
  loadingSavedRooms,
  onSignInGoogle,
  onSignOutGoogle,
  onRejoinSavedRoom,
  onComplete,
}) => {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [selectedSlot, setSelectedSlot] = useState<UserIdentity>('SAKSHAM');
  const [joinCode, setJoinCode] = useState<string>('');
  const [createCodeMode, setCreateCodeMode] = useState<'generated' | 'custom'>('generated');
  const [generatedCode, setGeneratedCode] = useState<string>(() => generateRoomCode(4));
  const [customCode, setCustomCode] = useState<string>('');

  const [createdRoomResult, setCreatedRoomResult] = useState<{
    session: RoomSessionInfo;
    roomCode: string;
    permanentRoom: PermanentRoomDoc;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [rejoiningRoomId, setRejoiningRoomId] = useState<string | null>(null);
  const [isExchangingInvite, setIsExchangingInvite] = useState<boolean>(false);

  const activeCreateCode = createCodeMode === 'generated' ? generatedCode : customCode;
  const strength = useMemo(() => evaluateRoomCodeStrength(activeCreateCode), [activeCreateCode]);

  // Handle legacy ?invite= links once signed in
  useEffect(() => {
    if (typeof window === 'undefined' || !firebaseUser) return;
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
          setError(data.error || 'This invite link is invalid or has already been used. Enter your room code instead.');
        }
      })
      .catch(() => {
        setError('Could not verify invite link. Enter your room code below.');
      })
      .finally(() => {
        setIsExchangingInvite(false);
      });
  }, [firebaseUser, onComplete]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsSigningIn(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleRejoinClick = async (room: PermanentRoomDoc) => {
    setError(null);
    setRejoiningRoomId(room.roomId);
    try {
      await onRejoinSavedRoom(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rejoin room.');
    } finally {
      setRejoiningRoomId(null);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      setError('Sign in with Google first to join your permanent room.');
      return;
    }
    const trimmed = joinCode.trim();
    if (trimmed.length < 4) {
      setError('Enter your room code to join.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const { room, slot } = await joinPermanentRoomByCode({
        user: firebaseUser,
        roomCode: trimmed,
      });

      const bridge = await connectRoomSyncBridge({
        roomId: room.roomId,
        roomCode: room.roomCode,
        slot,
        listenerNames: room.listenerNames,
        spotifyEnabled: room.spotifyEnabled,
      });

      if (!bridge.ok) {
        setError(bridge.error || 'Could not connect live sync.');
        setIsSubmitting(false);
        return;
      }

      onComplete(
        {
          roomId: room.roomId,
          slot,
          deviceId: bridge.deviceId,
          spotifyEnabled: room.spotifyEnabled,
          listenerNames: room.listenerNames,
          roomCode: room.roomCode,
        },
        room
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      setError('Sign in with Google first to create a permanent room.');
      return;
    }
    if (!strength.valid) {
      setError(strength.reason || 'Choose a stronger room code.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const room = await createPermanentRoom({
        user: firebaseUser,
        slot: selectedSlot,
        roomCode: activeCreateCode.trim(),
      });

      const bridge = await connectRoomSyncBridge({
        roomId: room.roomId,
        roomCode: room.roomCode,
        slot: selectedSlot,
        listenerNames: room.listenerNames,
        spotifyEnabled: room.spotifyEnabled,
      });

      if (!bridge.ok) {
        setError(bridge.error || 'Room created, but live sync failed to connect.');
        setIsSubmitting(false);
        return;
      }

      setCreatedRoomResult({
        roomCode: room.roomCode,
        permanentRoom: room,
        session: {
          roomId: room.roomId,
          slot: selectedSlot,
          deviceId: bridge.deviceId,
          spotifyEnabled: room.spotifyEnabled,
          listenerNames: room.listenerNames,
          roomCode: room.roomCode,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create room.');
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
    const shareText = `Join my Srisham room with code: ${createdRoomResult.roomCode}\n${window.location.origin}/`;
    await navigator.clipboard.writeText(shareText);
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2400);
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

        {!firebaseUser ? (
          <div className="space-y-4 relative z-10">
            <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2 text-center">
              <p className="text-[13px] font-medium text-white/90">
                Keep your room &amp; voice notes forever
              </p>
              <p className="text-[12px] text-white/56 leading-relaxed">
                Sign in once with Google so you automatically enter your room on every visit — no retyping room codes, and voice notes, notes, and drawings never vanish.
              </p>
            </div>

            {error && (
              <div role="alert" className="px-4 py-3 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={handleGoogleSignIn}
              className="glass-press w-full py-3.5 px-6 min-h-[48px] rounded-full font-medium text-[14px] disabled:opacity-50 flex items-center justify-center gap-2.5 cursor-pointer"
              style={{
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                color: 'var(--accent-ink)',
                boxShadow: '0 10px 28px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
              }}
            >
              <span>{isSigningIn ? 'Signing in…' : 'Continue with Google'}</span>
              {!isSigningIn && <ArrowRight className="w-4 h-4 stroke-[2]" />}
            </button>
          </div>
        ) : isExchangingInvite ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-[14px] font-medium text-white/88">Opening your private invite…</p>
            <p className="text-[12px] text-white/52">Verifying room pass</p>
          </div>
        ) : createdRoomResult ? (
          <div className="space-y-5 relative z-10">
            <div className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
              <div className="flex items-center gap-2 text-[12px] font-medium text-emerald-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Your permanent room is ready</span>
              </div>
              <p className="text-[12px] text-white/62 leading-relaxed">
                Share this room code with your partner once. After both of you join, your app will open straight into this room automatically every time.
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
                  <span>{copiedInvite ? 'Copied share' : 'Share invite'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onComplete(createdRoomResult.session, createdRoomResult.permanentRoom)}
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
            {/* Signed-in account pill */}
            <div className="flex items-center justify-between px-3.5 py-2 rounded-full bg-white/[0.04] text-[12px]">
              <span className="text-white/70 truncate">
                {firebaseUser.displayName || firebaseUser.email || 'Signed in'}
              </span>
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="text-white/48 hover:text-white/85 flex items-center gap-1 text-[11px] shrink-0 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign out</span>
              </button>
            </div>

            {/* 1-tap Saved Permanent Rooms */}
            {!loadingSavedRooms && savedRooms.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/52 px-1">
                  <Sparkles className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  <span>Your saved rooms (1-tap rejoin)</span>
                </div>
                <div className="space-y-2">
                  {savedRooms.map((room) => {
                    const seat = room.mySlot || resolveMemberSlot(room, firebaseUser.uid);
                    const seatLabel = seat === 'HER' ? room.listenerNames.HER : room.listenerNames.SAKSHAM;
                    const isJoiningThis = rejoiningRoomId === room.roomId;
                    return (
                      <button
                        key={room.roomId}
                        type="button"
                        disabled={Boolean(rejoiningRoomId)}
                        onClick={() => handleRejoinClick(room)}
                        className="liquid-glass-inner glass-press w-full px-4 py-3 rounded-[20px] flex items-center justify-between gap-3 text-left cursor-pointer disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-white/94 truncate">
                            {room.listenerNames.SAKSHAM} &amp; {room.listenerNames.HER}
                          </div>
                          <div className="text-[11px] text-white/52 truncate font-mono mt-0.5">
                            Seat: {seatLabel} · {room.roomCode}
                          </div>
                        </div>
                        <span
                          className="px-3.5 py-1.5 rounded-full text-[12px] font-medium shrink-0"
                          style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                        >
                          {isJoiningThis ? 'Opening…' : 'Rejoin'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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

            {mode === 'join' ? (
              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="join-room-code" className="type-micro flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-white/50" />
                    <span>Room Code</span>
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      setError(null);
                    }}
                    placeholder="e.g. maple-orbit-velvet-harbor"
                    className="liquid-glass-inner w-full px-4 py-3 min-h-[46px] rounded-[18px] font-mono text-[13px] text-white/94 placeholder:text-white/38 transition"
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <p className="text-[11px] text-white/46 px-1">
                    Your seat is assigned automatically and saved to your Google account.
                  </p>
                </div>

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
                        {strength.reason || 'Permanent cloud room · saved forever'}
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
                  disabled={isSubmitting || !strength.valid}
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
