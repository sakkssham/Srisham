/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { motion } from 'motion/react';
import {
  RotateCcw,
  Check,
  Heart,
  Play,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Link as LinkIcon,
  Download,
  RefreshCw,
  Smartphone,
  ShieldAlert,
  Minus,
  Plus,
} from 'lucide-react';
import {
  UI_SCALE_MIN,
  UI_SCALE_MAX,
  UI_SCALE_PRESETS,
  getClosestPresetId,
} from '../lib/ui-scale.js';
import { RollingNumber } from './ui/MotionPrimitives.js';
import {
  triggerHeartbeatHaptic,
  stopHeartbeatHapticStream,
  getSavedCustomPattern,
  saveCustomPattern,
  deleteCustomPattern,
  getActivePatternMode,
  setActivePatternMode,
  VibrationPatternMode,
  isVibrationSupported,
  getOrCreateAudioContext,
} from '../lib/haptic-heartbeat.js';
import { ListenerNamesModal } from './ListenerNamesModal.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { apiFetch, apiJson } from '../lib/api-client.js';
import { evaluateRoomCodeStrength, generateRoomCode } from '../lib/room-codes.js';
import { auth } from '../lib/firebase.js';
import {
  clearUserActiveRoom,
  deletePermanentRoom,
  PermanentRoomDoc,
  rotatePermanentRoomCode,
  updatePermanentRoomSettings,
} from '../lib/firestore-rooms.js';

interface RoomDeviceItem {
  id: string;
  slot: UserIdentity;
  deviceName: string;
  createdAt: number;
  lastSeenAt: number;
  isCurrent: boolean;
}

interface RoomMeSummary {
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  spotifyEnabled: boolean;
  spotifyConfigured: boolean;
  devices: RoomDeviceItem[];
  storageUsedBytes: number;
  storageLimitBytes: number;
  roomCode?: string;
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId?: string | null;
  roomCode?: string;
  permanentRoom?: PermanentRoomDoc | null;
  onPermanentRoomUpdated?: (next: PermanentRoomDoc) => void;
  myIdentity: UserIdentity;
  onResetSession: () => void;
  onOpenCustomization?: () => void;
  listenerNames?: {
    SAKSHAM: string;
    HER: string;
  };
  onUpdateListenerNames?: (names: { SAKSHAM: string; HER: string }) => void;
  onResetListenerNames?: () => void;
  keepScreenOn?: boolean;
  onToggleKeepScreenOn?: (val: boolean) => void;
  visualEffectsFull?: boolean;
  onToggleVisualEffectsFull?: (val: boolean) => void;
  uiScale?: number;
  onChangeUiScale?: (scale: number) => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  roomId,
  roomCode: initialRoomCode,
  permanentRoom,
  onPermanentRoomUpdated,
  myIdentity,
  onResetSession,
  onOpenCustomization,
  listenerNames = { SAKSHAM: 'Him', HER: 'Her' },
  onUpdateListenerNames,
  onResetListenerNames,
  keepScreenOn = false,
  onToggleKeepScreenOn,
  visualEffectsFull = false,
  onToggleVisualEffectsFull,
  uiScale = 1,
  onChangeUiScale,
}) => {
  const [roomInfo, setRoomInfo] = useState<RoomMeSummary | null>(null);
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showChangeCode, setShowChangeCode] = useState(false);
  const [newCodeDraft, setNewCodeDraft] = useState('');
  const [signOutOthers, setSignOutOthers] = useState(false);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);

  const [showNamesModal, setShowNamesModal] = useState(false);
  const [activePatternMode, setActiveModeState] = useState<VibrationPatternMode>('physiological');
  const [savedCustomPattern, setSavedCustomPattern] = useState<number[] | null>(null);

  const [isRecordingPadOpen, setIsRecordingPadOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isPadPressed, setIsPadPressed] = useState(false);
  const [recordedSegments, setRecordedSegments] = useState<number[]>([]);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const pressStartRef = useRef<number | null>(null);
  const releaseStartRef = useRef<number | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const playbackTimerRef = useRef<number | null>(null);

  const fetchRoomInfo = useCallback(async (reveal = false) => {
    try {
      const { ok, data } = await apiJson<RoomMeSummary>(
        reveal ? '/api/rooms/me?reveal=1' : '/api/rooms/me'
      );
      if (ok && data.roomId) {
        setRoomInfo(data);
        if (reveal && data.roomCode) {
          setRevealedCode(data.roomCode);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveModeState(getActivePatternMode());
      setSavedCustomPattern(getSavedCustomPattern());
      setIsRecording(false);
      setIsPadPressed(false);
      setRecordedSegments([]);
      setIsPlayingPreview(false);
      setSaveNotice(null);
      setConfirmLeave(false);
      setShowDeleteConfirm(false);
      setDeleteTyped('');
      setShowChangeCode(false);
      setRevealedCode(null);
      setRoomNotice(null);
      setRoomError(null);
      void fetchRoomInfo(false);
    }
  }, [isOpen, fetchRoomInfo]);

  const handleToggleReveal = async () => {
    if (revealedCode) {
      setRevealedCode(null);
      return;
    }
    await fetchRoomInfo(true);
  };

  const handleCopyCode = async () => {
    let code = revealedCode || initialRoomCode || permanentRoom?.roomCode || null;
    if (!code) {
      const { ok, data } = await apiJson<RoomMeSummary>('/api/rooms/me?reveal=1');
      if (ok && data.roomCode) {
        code = data.roomCode;
        setRevealedCode(code);
      }
    }
    if (code) {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyInviteLink = async () => {
    setRoomError(null);
    const partnerSlot: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    const { ok, data } = await apiJson('/api/rooms/invite', {
      method: 'POST',
      body: JSON.stringify({ targetSlot: partnerSlot }),
    });
    if (ok && data.inviteToken) {
      const url = `${window.location.origin}/?invite=${encodeURIComponent(data.inviteToken)}`;
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setRoomNotice('Single-use 24h invite link copied');
      window.setTimeout(() => setCopiedInvite(false), 2400);
    } else {
      setRoomError(data.error || 'Could not create invite link');
    }
  };

  const handleChangeCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = newCodeDraft.trim() || generateRoomCode(4);
    const check = evaluateRoomCodeStrength(candidate);
    if (!check.valid) {
      setRoomError(check.reason || 'Choose a stronger room code');
      return;
    }

    setIsBusy(true);
    setRoomError(null);
    try {
      const uid = auth.currentUser?.uid;
      if (permanentRoom && uid) {
        const rotated = await rotatePermanentRoomCode(permanentRoom, candidate, uid);
        onPermanentRoomUpdated?.({
          ...permanentRoom,
          codeHash: rotated.codeHash,
          roomCode: rotated.roomCode,
        });
      }
      const { ok, data } = await apiJson('/api/rooms/code', {
        method: 'POST',
        body: JSON.stringify({
          newCode: candidate,
          signOutOtherDevices: signOutOthers,
        }),
      });
      if (ok && data.success) {
        setRevealedCode(data.roomCode);
        setShowChangeCode(false);
        setNewCodeDraft('');
        setRoomNotice('Room code updated. All room data was preserved.');
        await fetchRoomInfo(false);
      } else if (permanentRoom && uid) {
        setRevealedCode(candidate);
        setShowChangeCode(false);
        setNewCodeDraft('');
        setRoomNotice('Room code updated permanently.');
      } else {
        setRoomError(data.error || 'Could not change room code');
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Could not change room code');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemoveDevice = async (deviceId: string, isCurrent: boolean) => {
    setIsBusy(true);
    setRoomError(null);
    try {
      const { ok, data } = await apiJson(`/api/rooms/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
      });
      if (ok) {
        if (isCurrent) {
          onResetSession();
          onClose();
        } else {
          await fetchRoomInfo(false);
          setRoomNotice('Device removed from room');
        }
      } else {
        setRoomError(data.error || 'Could not remove device');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleSpotifyEnabled = async (next: boolean) => {
    if (roomId && auth.currentUser?.uid) {
      await updatePermanentRoomSettings(roomId, { spotifyEnabled: next }).catch(() => {});
    }
    const { ok } = await apiJson('/api/rooms/settings', {
      method: 'PATCH',
      body: JSON.stringify({ spotifyEnabled: next }),
    });
    if (ok || roomId) {
      setRoomInfo((prev) => (prev ? { ...prev, spotifyEnabled: next } : prev));
    }
  };

  const handleExportRoom = async () => {
    setIsBusy(true);
    setRoomError(null);
    try {
      const res = await apiFetch('/api/rooms/export');
      if (!res.ok) {
        setRoomError('Could not export room archive');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `synctwo-room-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setRoomNotice('Room archive downloaded');
    } catch {
      setRoomError('Export failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      await clearUserActiveRoom(uid).catch(() => {});
    }
    await apiJson('/api/rooms/leave', { method: 'POST' }).catch(() => {});
    onResetSession();
    onClose();
  };

  const handleDeleteRoom = async () => {
    if (deleteTyped.trim() !== 'DELETE ROOM') return;
    setIsBusy(true);
    setRoomError(null);
    try {
      const uid = auth.currentUser?.uid;
      if (roomId && uid) {
        await deletePermanentRoom(roomId, uid);
      }
      const { ok, data } = await apiJson('/api/rooms', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'DELETE ROOM' }),
      });
      if (ok || (roomId && uid)) {
        onResetSession();
        onClose();
      } else {
        setRoomError(data.error || 'Could not delete room');
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Could not delete room');
    } finally {
      setIsBusy(false);
    }
  };

  // Haptics handlers (preserved intact)
  const handleSelectMode = (mode: VibrationPatternMode) => {
    setActivePatternMode(mode);
    setActiveModeState(mode);
    triggerHeartbeatHaptic(
      mode === 'custom' && savedCustomPattern
        ? { pattern: savedCustomPattern }
        : { pattern: mode as any }
    );
  };

  const handleStartRecordingSession = () => {
    getOrCreateAudioContext();
    setIsRecording(true);
    setRecordedSegments([]);
    pressStartRef.current = null;
    releaseStartRef.current = null;
    setSaveNotice(null);
    if (recordingTimerRef.current) window.clearTimeout(recordingTimerRef.current);
    recordingTimerRef.current = window.setTimeout(() => {
      handleStopRecordingSession();
    }, 6500);
  };

  const handleStopRecordingSession = () => {
    setIsRecording(false);
    setIsPadPressed(false);
    pressStartRef.current = null;
    releaseStartRef.current = null;
    if (recordingTimerRef.current) {
      window.clearTimeout(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    stopHeartbeatHapticStream();
  };

  const handlePadPointerDown = () => {
    getOrCreateAudioContext();
    if (!isRecording) handleStartRecordingSession();
    const now = Date.now();
    setIsPadPressed(true);
    if (releaseStartRef.current !== null) {
      const pauseDuration = Math.max(30, Math.min(1800, now - releaseStartRef.current));
      setRecordedSegments((prev) => [...prev, pauseDuration]);
      releaseStartRef.current = null;
    }
    pressStartRef.current = now;
    if (isVibrationSupported()) {
      try {
        navigator.vibrate(1000);
      } catch {}
    } else {
      triggerHeartbeatHaptic({ strength: 'strong' });
    }
  };

  const handlePadPointerUp = () => {
    if (!isPadPressed) return;
    setIsPadPressed(false);
    if (isVibrationSupported()) {
      try {
        navigator.vibrate(0);
      } catch {}
    }
    const now = Date.now();
    if (pressStartRef.current !== null) {
      const pulseDuration = Math.max(40, Math.min(1500, now - pressStartRef.current));
      setRecordedSegments((prev) => [...prev, pulseDuration]);
      pressStartRef.current = null;
      releaseStartRef.current = now;
    }
  };

  const handlePreviewRecorded = () => {
    if (recordedSegments.length === 0) return;
    setIsPlayingPreview(true);
    triggerHeartbeatHaptic({ pattern: recordedSegments });
    const totalDuration = recordedSegments.reduce((a, b) => a + b, 0);
    if (playbackTimerRef.current) window.clearTimeout(playbackTimerRef.current);
    playbackTimerRef.current = window.setTimeout(() => setIsPlayingPreview(false), totalDuration + 100);
  };

  const handleSaveRecordedPattern = () => {
    if (recordedSegments.length === 0) return;
    const cleanPattern = [...recordedSegments];
    saveCustomPattern(cleanPattern);
    setSavedCustomPattern(cleanPattern);
    setActivePatternMode('custom');
    setActiveModeState('custom');
    setSaveNotice('Saved');
    window.setTimeout(() => setSaveNotice(null), 2400);
  };

  const handleDeleteCustomPattern = () => {
    deleteCustomPattern();
    setSavedCustomPattern(null);
    setActiveModeState('physiological');
    setRecordedSegments([]);
    setSaveNotice('Cleared');
    window.setTimeout(() => setSaveNotice(null), 2000);
  };

  const usedPct = roomInfo
    ? Math.min(100, Math.round((roomInfo.storageUsedBytes / Math.max(1, roomInfo.storageLimitBytes)) * 100))
    : 0;

  return (
    <>
      <LiquidGlassSheet
        isOpen={isOpen}
        onClose={onClose}
        title="Settings"
        subtitle="Display size, room, playback & tactile haptics"
      >
        <div className="space-y-9 pb-4">
          {roomNotice && (
            <div className="surface-subtle rounded-[12px] px-4 py-3 text-[13px] text-emerald-200">
              {roomNotice}
            </div>
          )}
          {roomError && (
            <div role="alert" className="rounded-[12px] border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
              {roomError}
            </div>
          )}

          {/* Display size / layout density */}
          {onChangeUiScale && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="type-label">Display size</span>
                <span className="text-[13px] font-medium text-white/75">
                  <RollingNumber value={Math.round(uiScale * 100)} />%
                </span>
              </div>

              <div className="surface-subtle space-y-4 rounded-[20px] p-4">
                <div className="grid grid-cols-4 gap-1 rounded-full bg-[#09090B]/80 p-1">
                  {UI_SCALE_PRESETS.map((preset) => {
                    const active = getClosestPresetId(uiScale) === preset.id && Math.abs(uiScale - preset.scale) < 0.03;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeUiScale(preset.scale)}
                        aria-pressed={active}
                        className="relative flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-1.5 py-2 text-[12px] font-medium transition-colors"
                        style={{
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {active && (
                          <motion.span
                            layoutId="display-scale-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-white/12"
                          />
                        )}
                        <span className="relative z-10 whitespace-nowrap">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={uiScale <= UI_SCALE_MIN}
                    onClick={() => onChangeUiScale(Math.max(UI_SCALE_MIN, uiScale - 0.03))}
                    aria-label="Decrease display size"
                    className="surface-flat glass-press flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white disabled:opacity-35"
                  >
                    <Minus className="h-4 w-4" strokeWidth={1.6} />
                  </button>

                  <p className="min-w-0 flex-1 text-center text-[13px] leading-snug text-white/62">
                    Scales artwork, controls, and spacing to fit your screen cleanly without zooming.
                  </p>

                  <button
                    type="button"
                    disabled={uiScale >= UI_SCALE_MAX}
                    onClick={() => onChangeUiScale(Math.min(UI_SCALE_MAX, uiScale + 0.03))}
                    aria-label="Increase display size"
                    className="surface-flat glass-press flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white disabled:opacity-35"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Room section */}
          <div className="space-y-3">
            <span className="type-label block">Room</span>

            <div className="surface-subtle space-y-3 rounded-[20px] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] text-white/50">Room code</div>
                  <div className="mt-0.5 select-all truncate font-mono text-[13px] text-white">
                    {revealedCode || '••••-••••-••••-••••'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleReveal}
                    aria-label={revealedCode ? 'Hide room code' : 'Reveal room code'}
                    className="surface-flat glass-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-white/75 hover:text-white"
                  >
                    {revealedCode ? <EyeOff className="h-4 w-4" strokeWidth={1.6} /> : <Eye className="h-4 w-4" strokeWidth={1.6} />}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="surface-flat glass-press flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-white"
                  >
                    {copiedCode ? <Check className="h-4 w-4 text-emerald-300" strokeWidth={1.6} /> : <Copy className="h-4 w-4" strokeWidth={1.6} />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="surface-flat glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-white"
                >
                  {copiedInvite ? <Check className="h-4 w-4 text-emerald-300" strokeWidth={1.6} /> : <LinkIcon className="h-4 w-4" strokeWidth={1.6} />}
                  <span>{copiedInvite ? 'Invite copied' : 'Copy 24h invite link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowChangeCode((p) => !p);
                    if (!newCodeDraft) setNewCodeDraft(generateRoomCode(4));
                  }}
                  className="surface-flat glass-press min-h-[44px] cursor-pointer rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 hover:text-white"
                >
                  {showChangeCode ? 'Cancel' : 'Change code'}
                </button>
              </div>

              {showChangeCode && (
                <form onSubmit={handleChangeCodeSubmit} className="space-y-3 border-t border-white/8 pt-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCodeDraft}
                      onChange={(e) => setNewCodeDraft(e.target.value)}
                      placeholder="New room code (min 16 chars)"
                      className="min-h-[44px] flex-1 rounded-[12px] border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-base text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setNewCodeDraft(generateRoomCode(4))}
                      aria-label="Regenerate code"
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/8 text-white"
                    >
                      <RefreshCw className="h-4 w-4" strokeWidth={1.6} />
                    </button>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] text-white/75">
                    <input
                      type="checkbox"
                      checked={signOutOthers}
                      onChange={(e) => setSignOutOthers(e.target.checked)}
                    />
                    <span>Sign out other paired devices</span>
                  </label>
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="glass-press min-h-[44px] w-full cursor-pointer rounded-full bg-white py-2.5 text-[13px] font-medium text-[#09090B]"
                  >
                    Save new room code
                  </button>
                </form>
              )}
            </div>

            {roomInfo && roomInfo.devices.length > 0 && (
              <div className="surface-subtle space-y-2.5 rounded-[20px] p-4">
                <div className="text-[13px] text-white/50">Paired devices ({roomInfo.devices.length})</div>
                <div className="divide-y divide-white/8">
                  {roomInfo.devices.map((dev) => (
                    <div key={dev.id} className="flex items-center justify-between gap-2 py-2.5 text-[13px] first:pt-1 last:pb-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <Smartphone className="h-4 w-4 shrink-0 text-white/50" strokeWidth={1.6} />
                        <span className="truncate text-white">
                          {dev.deviceName} · {dev.slot === 'HER' ? listenerNames.HER : listenerNames.SAKSHAM}
                        </span>
                        {dev.isCurrent && (
                          <span className="shrink-0 text-[13px] text-white/50">This phone</span>
                        )}
                      </div>
                      {!dev.isCurrent && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRemoveDevice(dev.id, false)}
                          className="cursor-pointer px-2 py-1 text-[13px] text-rose-300 hover:text-rose-200"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {roomInfo && (
              <div className="surface-subtle space-y-3.5 rounded-[20px] p-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-white/75">Voice notes storage</span>
                    <span className="tabular-nums text-white/50">
                      {formatMb(roomInfo.storageUsedBytes)} / {formatMb(roomInfo.storageLimitBytes)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${usedPct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                  <div>
                    <div className="text-[15px] font-medium text-white">Show Spotify tab</div>
                    <div className="text-[13px] text-white/50">
                      Hide if you only use Playlist, Search, and Voice Notes
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={roomInfo.spotifyEnabled}
                    onChange={(e) => handleToggleSpotifyEnabled(e.target.checked)}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleExportRoom}
                  className="surface-flat glass-press flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-medium text-white"
                >
                  <Download className="h-4 w-4" strokeWidth={1.6} />
                  <span>Export room data &amp; voice notes (ZIP)</span>
                </button>
              </div>
            )}
          </div>

          {/* Lock-screen & playback */}
          <div className="space-y-3">
            <span className="type-label block">Lock-screen &amp; playback</span>
            <div className="surface-subtle space-y-3 rounded-[20px] p-4">
              {onToggleKeepScreenOn && (
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <div className="text-[15px] font-medium text-white">Keep screen on while playing</div>
                    <div className="text-[13px] text-white/50">
                      Prevents OS sleep using Wake Lock (uses slightly more battery)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={keepScreenOn}
                    onChange={(e) => onToggleKeepScreenOn(e.target.checked)}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                </label>
              )}

              {onToggleVisualEffectsFull && (
                <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/8 pt-3">
                  <div>
                    <div className="text-[15px] font-medium text-white">Visual effects: Full</div>
                    <div className="text-[13px] text-white/50">
                      Off by default on iPhone to protect lock-screen audio. Reload required when changing.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={visualEffectsFull}
                    onChange={(e) => onToggleVisualEffectsFull(e.target.checked)}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Heartbeat haptics */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="type-label">Heartbeat haptics</span>
              <button
                type="button"
                onClick={() => setIsRecordingPadOpen((p) => !p)}
                className="cursor-pointer text-[13px] font-medium"
                style={{ color: 'var(--accent)' }}
              >
                {isRecordingPadOpen ? 'Done' : 'Record custom'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'physiological', label: 'Lub-dub', desc: 'Natural pulse' },
                { id: 'gentle', label: 'Gentle', desc: 'Soft flutter' },
                { id: 'strong', label: 'Deep', desc: 'Firm beat' },
                {
                  id: 'custom',
                  label: savedCustomPattern ? 'Custom beat' : 'Custom',
                  desc: savedCustomPattern ? `${savedCustomPattern.length} steps` : 'Not recorded',
                  disabled: !savedCustomPattern,
                },
              ].map((preset) => {
                const isSelected = activePatternMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={preset.disabled}
                    onClick={() => handleSelectMode(preset.id as VibrationPatternMode)}
                    className="surface-subtle glass-press cursor-pointer rounded-[12px] p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-35"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                      borderColor: isSelected ? 'var(--accent-border)' : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-medium text-white">{preset.label}</span>
                      {isSelected && (
                        <Check className="h-4 w-4" strokeWidth={1.8} style={{ color: 'var(--accent)' }} />
                      )}
                    </div>
                    <span className="mt-0.5 block text-[13px] text-white/50">{preset.desc}</span>
                  </button>
                );
              })}
            </div>

            {isRecordingPadOpen && (
              <div className="space-y-4 pt-3">
                <p className="text-[13px] text-white/62">Tap or hold to record your rhythm.</p>
                <div className="flex justify-center">
                  <button
                    type="button"
                    onPointerDown={handlePadPointerDown}
                    onPointerUp={handlePadPointerUp}
                    onPointerCancel={handlePadPointerUp}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`surface-flat flex h-24 w-24 cursor-pointer touch-none select-none flex-col items-center justify-center gap-1 rounded-full transition-transform duration-150 ${
                      isPadPressed ? 'scale-92' : 'scale-100'
                    }`}
                  >
                    <Heart
                      className="h-7 w-7"
                      strokeWidth={1.6}
                      style={{
                        color: isPadPressed ? 'var(--accent)' : 'rgba(255,255,255,0.75)',
                        fill: isPadPressed ? 'var(--accent)' : 'none',
                      }}
                    />
                    <span className="text-[13px] text-white/62">
                      {isPadPressed ? 'Hold' : isRecording ? 'Tap' : 'Start'}
                    </span>
                  </button>
                </div>

                {recordedSegments.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isPlayingPreview}
                      onClick={handlePreviewRecorded}
                      className="surface-flat glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-[13px] font-medium text-white"
                    >
                      <Play className="h-4 w-4" strokeWidth={1.6} />
                      <span>{isPlayingPreview ? 'Playing' : 'Test'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveRecordedPattern}
                      className="glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-3 py-2.5 text-[13px] font-medium text-[#09090B]"
                    >
                      <Check className="h-4 w-4" strokeWidth={1.8} />
                      <span>{saveNotice || 'Save'}</span>
                    </button>
                    {savedCustomPattern && (
                      <button
                        type="button"
                        onClick={handleDeleteCustomPattern}
                        aria-label="Delete custom pattern"
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/8 text-white/62 hover:text-white"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick links, Leave & Delete */}
          <div className="space-y-2.5 pt-1">
            {onOpenCustomization && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomization();
                }}
                className="surface-subtle glass-press min-h-[48px] w-full cursor-pointer rounded-full px-4 py-3 text-[15px] font-medium text-white hover:bg-white/6"
              >
                Mood &amp; atmosphere
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNamesModal(true)}
              className="surface-subtle glass-press min-h-[48px] w-full cursor-pointer rounded-full px-4 py-3 text-[15px] font-medium text-white hover:bg-white/6"
            >
              Edit listener names
            </button>

            {!confirmLeave ? (
              <button
                type="button"
                onClick={() => setConfirmLeave(true)}
                className="glass-press flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-3 text-[13px] font-medium text-white/62 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.6} />
                <span>Leave room on this device</span>
              </button>
            ) : (
              <div className="surface-subtle space-y-3 rounded-[20px] p-4">
                <p className="text-center text-[13px] leading-relaxed text-white/75">
                  Your room, voice notes, and notes stay permanently saved. You can rejoin in one tap anytime.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="surface-flat glass-press min-h-[44px] flex-1 cursor-pointer rounded-full py-2.5 text-[13px] font-medium text-white/75"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveRoom}
                    className="glass-press min-h-[44px] flex-1 cursor-pointer rounded-full bg-white py-2.5 text-[13px] font-medium text-[#09090B]"
                  >
                    Leave room
                  </button>
                </div>
              </div>
            )}

            {!showDeleteConfirm ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="glass-press flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-3 text-[13px] font-medium text-rose-300 hover:text-rose-200"
              >
                <ShieldAlert className="h-4 w-4" strokeWidth={1.6} />
                <span>Delete room permanently</span>
              </button>
            ) : (
              <div className="space-y-3 rounded-[20px] border border-rose-400/25 bg-rose-500/8 p-4">
                <p className="text-[13px] leading-relaxed text-rose-200">
                  This permanently deletes all room songs, likes, voice notes, drawings, and notes for both phones. Type <strong>DELETE ROOM</strong> to confirm.
                </p>
                <input
                  type="text"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder="DELETE ROOM"
                  className="min-h-[44px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 font-mono text-base text-white"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setDeleteTyped('');
                    }}
                    className="surface-flat glass-press min-h-[44px] flex-1 cursor-pointer rounded-full py-2.5 text-[13px] text-white/75"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || deleteTyped.trim() !== 'DELETE ROOM'}
                    onClick={handleDeleteRoom}
                    className="glass-press min-h-[44px] flex-1 cursor-pointer rounded-full bg-rose-500 py-2.5 text-[13px] font-medium text-white disabled:opacity-35"
                  >
                    Delete forever
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </LiquidGlassSheet>

      <ListenerNamesModal
        isOpen={showNamesModal}
        onClose={() => setShowNamesModal(false)}
        myIdentity={myIdentity}
        currentNames={listenerNames}
        onSaveNames={(names) => onUpdateListenerNames?.(names)}
        onResetNames={() => onResetListenerNames?.()}
      />
    </>
  );
};
