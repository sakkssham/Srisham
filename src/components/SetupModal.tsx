/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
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
import { SkeletonList, StaggerItem, StaggerList } from './ui/MotionPrimitives.js';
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
    <div className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-[#09090B] px-5 py-8 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="surface-flat relative my-auto w-full max-w-[440px] space-y-7 rounded-[20px] p-6 text-white sm:p-9"
      >
        {/* Header */}
        <div className="space-y-2.5 text-center">
          <div className="surface-subtle mb-1 inline-flex h-12 w-12 items-center justify-center rounded-full">
            <Disc3 className="h-6 w-6" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
          </div>
          <h1 className="type-hero">Srisham</h1>
          <p className="type-caption">Private synchronized listening room for two</p>
        </div>

        {!firebaseUser ? (
          <div className="space-y-4">
            <div className="surface-subtle space-y-2 rounded-[20px] p-4 text-center">
              <p className="text-[15px] font-medium text-white">
                Keep your room and voice notes forever
              </p>
              <p className="text-[13px] leading-relaxed text-white/62">
                Sign in once with Google so you open straight into your room automatically — no retyping room codes, and voice notes, notes, and drawings stay saved.
              </p>
            </div>

            {error && (
              <div role="alert" className="rounded-[12px] border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={handleGoogleSignIn}
              className="glass-press flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-white px-6 py-3.5 text-[15px] font-medium text-[#09090B] hover:bg-white/92 disabled:opacity-50"
            >
              <span>{isSigningIn ? 'Signing in…' : 'Continue with Google'}</span>
              {!isSigningIn && <ArrowRight className="h-4 w-4" strokeWidth={1.8} />}
            </button>
          </div>
        ) : isExchangingInvite ? (
          <div className="space-y-3 py-10 text-center">
            <p className="text-[15px] font-medium text-white">Opening your private invite…</p>
            <p className="text-[13px] text-white/62">Verifying room pass</p>
          </div>
        ) : createdRoomResult ? (
          <div className="space-y-5">
            <div className="surface-subtle space-y-3 rounded-[20px] p-4">
              <div className="flex items-center gap-2 text-[13px] font-medium text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                <span>Your permanent room is ready</span>
              </div>
              <p className="text-[13px] leading-relaxed text-white/62">
                Share this room code with your partner once. After both of you join, your app opens straight into this room automatically every time.
              </p>

              <div className="select-all break-all rounded-[12px] border border-white/10 bg-[#09090B] p-3.5 text-center font-mono text-[15px] text-white">
                {createdRoomResult.roomCode}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyCreatedCode}
                  className="surface-flat glass-press flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-[13px] font-medium text-white"
                >
                  {copiedCode ? <Check className="h-4 w-4 text-emerald-300" strokeWidth={1.6} /> : <Copy className="h-4 w-4" strokeWidth={1.6} />}
                  <span>{copiedCode ? 'Copied' : 'Copy code'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyOneTimeInvite}
                  className="surface-flat glass-press flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-[13px] font-medium text-white"
                >
                  {copiedInvite ? <Check className="h-4 w-4 text-emerald-300" strokeWidth={1.6} /> : <LinkIcon className="h-4 w-4" strokeWidth={1.6} />}
                  <span>{copiedInvite ? 'Copied share' : 'Share invite'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onComplete(createdRoomResult.session, createdRoomResult.permanentRoom)}
              className="glass-press flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-[15px] font-medium text-[#09090B]"
            >
              <span>Enter room</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="surface-subtle flex items-center justify-between rounded-full px-4 py-2 text-[13px]">
              <span className="truncate text-white/75">
                {firebaseUser.displayName || firebaseUser.email || 'Signed in'}
              </span>
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px] text-white/50 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Sign out</span>
              </button>
            </div>

            {loadingSavedRooms && (
              <div className="space-y-2.5">
                <div className="type-label flex items-center gap-1.5 px-1">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                  <span>Loading your saved rooms</span>
                </div>
                <SkeletonList rows={2} compact />
              </div>
            )}

            {!loadingSavedRooms && savedRooms.length > 0 && (
              <div className="space-y-3">
                <div className="type-label flex items-center gap-1.5 px-1">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                  <span>Your saved rooms</span>
                </div>
                <StaggerList className="space-y-2.5">
                  {savedRooms.map((room, idx) => {
                    const seat = room.mySlot || resolveMemberSlot(room, firebaseUser.uid);
                    const seatLabel = seat === 'HER' ? room.listenerNames.HER : room.listenerNames.SAKSHAM;
                    const isJoiningThis = rejoiningRoomId === room.roomId;
                    return (
                      <StaggerItem key={room.roomId} index={idx}>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.985 }}
                          disabled={Boolean(rejoiningRoomId)}
                          onClick={() => handleRejoinClick(room)}
                          className="surface-subtle glass-press flex min-h-[60px] w-full cursor-pointer items-center justify-between gap-3 rounded-[20px] px-4 py-3 text-left disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-medium text-white">
                              {room.listenerNames.SAKSHAM} &amp; {room.listenerNames.HER}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[13px] text-white/50">
                              {seatLabel} · {room.roomCode}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#09090B]">
                            {isJoiningThis ? 'Opening…' : 'Rejoin'}
                          </span>
                        </motion.button>
                      </StaggerItem>
                    );
                  })}
                </StaggerList>
              </div>
            )}

            <div className="surface-subtle grid grid-cols-2 gap-1 rounded-full p-1">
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
                    className="relative min-h-[44px] cursor-pointer rounded-full py-2 text-[13px] font-medium transition-colors"
                    style={{
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="setup-mode-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-white/12"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {mode === 'join' ? (
              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="join-room-code" className="type-label flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-white/50" strokeWidth={1.6} />
                    <span>Room code</span>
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
                    className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-4 py-3 font-mono text-base text-white placeholder:text-white/38"
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <p className="px-1 text-[13px] text-white/50">
                    Your seat is assigned automatically and saved to your Google account.
                  </p>
                </div>

                {error && (
                  <div role="alert" className="rounded-[12px] border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || joinCode.trim().length < 4}
                  className="glass-press flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-[15px] font-medium text-[#09090B] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>{isSubmitting ? 'Connecting private room…' : 'Join private room'}</span>
                  {!isSubmitting && <ArrowRight className="h-4 w-4" strokeWidth={1.8} />}
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label className="type-label block">1. Pick your seat</label>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { id: 'SAKSHAM' as UserIdentity, label: 'Him', caption: 'Android / Chrome' },
                        { id: 'HER' as UserIdentity, label: 'Her', caption: 'iPhone / Safari' },
                      ] as const
                    ).map((item) => {
                      const selected = selectedSlot === item.id;
                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          aria-pressed={selected}
                          onClick={() => {
                            setSelectedSlot(item.id);
                            setError(null);
                          }}
                          className="surface-subtle relative flex min-h-[68px] cursor-pointer flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[20px] px-3 py-3 text-center"
                          style={{
                            borderColor: selected ? 'var(--accent-border)' : undefined,
                          }}
                        >
                          {selected && (
                            <motion.span
                              layoutId="setup-seat-pill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                              className="absolute inset-0 rounded-[20px]"
                              style={{ backgroundColor: 'var(--accent-soft)' }}
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10 text-[15px] font-semibold text-white">{item.label}</span>
                          <span className="relative z-10 text-[13px] text-white/62">{item.caption}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="type-label">2. Choose room code</label>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateCodeMode((prev) => (prev === 'generated' ? 'custom' : 'generated'));
                        setError(null);
                      }}
                      className="min-h-[44px] cursor-pointer px-1 text-[13px] font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      {createCodeMode === 'generated' ? 'Use custom code' : 'Use 4-word code'}
                    </button>
                  </div>

                  {createCodeMode === 'generated' ? (
                    <div className="surface-subtle flex items-center justify-between gap-2 rounded-[12px] px-3.5 py-2.5">
                      <span className="select-all truncate font-mono text-[13px] text-white">
                        {generatedCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setGeneratedCode(generateRoomCode(4))}
                        aria-label="Generate another 4-word room code"
                        className="glass-press flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/8 hover:text-white"
                      >
                        <RefreshCw className="h-4 w-4" strokeWidth={1.6} />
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
                      className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-4 py-3 font-mono text-base text-white placeholder:text-white/38"
                      autoComplete="off"
                      spellCheck="false"
                    />
                  )}

                  <div className="space-y-1.5">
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
                    <div className="flex items-center justify-between text-[13px]">
                      <span style={{ color: strengthColor }}>{strength.label}</span>
                      <span className="text-white/50">
                        {strength.reason || 'Permanent cloud room'}
                      </span>
                    </div>
                  </div>
                </div>

                {error && (
                  <div role="alert" className="rounded-[12px] border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || !strength.valid}
                  className="glass-press flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-[15px] font-medium text-[#09090B] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>{isSubmitting ? 'Securing private room…' : 'Create private room'}</span>
                  {!isSubmitting && <ArrowRight className="h-4 w-4" strokeWidth={1.8} />}
                </button>
              </form>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
