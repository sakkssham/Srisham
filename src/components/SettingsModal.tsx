/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { UserIdentity } from '../lib/session-state.js';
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
} from 'lucide-react';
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
        subtitle="Room, playback reliability & tactile haptics"
      >
        <div className="space-y-7 pb-3">
          {roomNotice && (
            <div className="liquid-glass-inner px-4 py-2.5 rounded-[16px] text-[12px] text-emerald-200">
              {roomNotice}
            </div>
          )}
          {roomError && (
            <div role="alert" className="px-4 py-2.5 rounded-[16px] bg-rose-500/15 text-[12px] text-rose-200">
              {roomError}
            </div>
          )}

          {/* ROOM SECTION */}
          <div className="space-y-3">
            <span className="type-micro block">Room</span>

            {/* Tap-to-reveal room code */}
            <div className="liquid-glass-inner p-3.5 rounded-[20px] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-white/48">Room code</div>
                  <div className="font-mono text-[13px] text-white/92 truncate mt-0.5 select-all">
                    {revealedCode || '••••-••••-••••-••••'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleReveal}
                    aria-label={revealedCode ? 'Hide room code' : 'Reveal room code'}
                    className="liquid-glass-inner glass-press w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
                  >
                    {revealedCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="liquid-glass-inner glass-press px-3.5 py-2 min-h-[36px] rounded-full text-[12px] font-medium text-white/90 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="liquid-glass-inner glass-press flex-1 min-h-[40px] px-3.5 py-2 rounded-full text-[12px] font-medium text-white/90 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <LinkIcon className="w-3.5 h-3.5" />}
                  <span>{copiedInvite ? 'Invite copied' : 'Copy 24h invite link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowChangeCode((p) => !p);
                    if (!newCodeDraft) setNewCodeDraft(generateRoomCode(4));
                  }}
                  className="liquid-glass-inner glass-press min-h-[40px] px-3.5 py-2 rounded-full text-[12px] font-medium text-white/75 hover:text-white cursor-pointer"
                >
                  {showChangeCode ? 'Cancel' : 'Change code'}
                </button>
              </div>

              {showChangeCode && (
                <form onSubmit={handleChangeCodeSubmit} className="pt-2 space-y-2.5 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCodeDraft}
                      onChange={(e) => setNewCodeDraft(e.target.value)}
                      placeholder="New room code (min 16 chars)"
                      className="flex-1 px-3 py-2 bg-black/35 rounded-[14px] font-mono text-[12px] text-white/94"
                    />
                    <button
                      type="button"
                      onClick={() => setNewCodeDraft(generateRoomCode(4))}
                      aria-label="Regenerate code"
                      className="w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-white/80 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-white/70 cursor-pointer">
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
                    className="glass-press w-full py-2.5 min-h-[40px] rounded-full text-[12px] font-medium cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                  >
                    Save new room code
                  </button>
                </form>
              )}
            </div>

            {/* Paired Devices */}
            {roomInfo && roomInfo.devices.length > 0 && (
              <div className="liquid-glass-inner p-3.5 rounded-[20px] space-y-2.5">
                <div className="text-[11px] text-white/50">Paired devices ({roomInfo.devices.length})</div>
                <div className="space-y-2">
                  {roomInfo.devices.map((dev) => (
                    <div key={dev.id} className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Smartphone className="w-3.5 h-3.5 text-white/50 shrink-0" />
                        <span className="text-white/90 truncate">
                          {dev.deviceName} · {dev.slot === 'HER' ? listenerNames.HER : listenerNames.SAKSHAM}
                        </span>
                        {dev.isCurrent && (
                          <span className="text-[10px] text-white/48 shrink-0">This phone</span>
                        )}
                      </div>
                      {!dev.isCurrent && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRemoveDevice(dev.id, false)}
                          className="text-[11px] text-rose-300 hover:text-rose-200 px-2 py-1 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Room Voice Note Storage Usage + Spotify Room Toggle + ZIP Export */}
            {roomInfo && (
              <div className="liquid-glass-inner p-3.5 rounded-[20px] space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-white/75">Voice Notes storage</span>
                    <span className="tabular-nums text-white/58">
                      {formatMb(roomInfo.storageUsedBytes)} / {formatMb(roomInfo.storageLimitBytes)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${usedPct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                  <div>
                    <div className="text-[13px] font-medium text-white/90">Show Spotify tab</div>
                    <div className="text-[11px] text-white/48">
                      Hide if you only use Playlist, Search &amp; Voice Notes
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={roomInfo.spotifyEnabled}
                    onChange={(e) => handleToggleSpotifyEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleExportRoom}
                  className="liquid-glass-inner glass-press w-full py-2.5 min-h-[42px] rounded-full text-[12px] font-medium text-white/88 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export room data &amp; voice notes (ZIP)</span>
                </button>
              </div>
            )}
          </div>

          {/* PLAYBACK & LOCK-SCREEN RELIABILITY */}
          <div className="space-y-3">
            <span className="type-micro block">Lock-Screen &amp; Playback</span>
            <div className="liquid-glass-inner p-3.5 rounded-[20px] space-y-3">
              {onToggleKeepScreenOn && (
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-[13px] font-medium text-white/90">Keep screen on while playing</div>
                    <div className="text-[11px] text-white/48">
                      Prevents OS sleep using Wake Lock (uses slightly more battery)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={keepScreenOn}
                    onChange={(e) => onToggleKeepScreenOn(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                </label>
              )}

              {onToggleVisualEffectsFull && (
                <label className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 cursor-pointer">
                  <div>
                    <div className="text-[13px] font-medium text-white/90">Visual effects: Full</div>
                    <div className="text-[11px] text-white/48">
                      Off by default on iPhone to protect lock-screen audio. Reload required when changing.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={visualEffectsFull}
                    onChange={(e) => onToggleVisualEffectsFull(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Heartbeat Haptic Pattern (preserved) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="type-micro">Heartbeat Haptics</span>
              <button
                type="button"
                onClick={() => setIsRecordingPadOpen((p) => !p)}
                className="text-[12px] font-medium cursor-pointer transition-opacity hover:opacity-100 opacity-80"
                style={{ color: 'var(--accent)' }}
              >
                {isRecordingPadOpen ? 'Done' : 'Record custom'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'physiological', label: 'Lub-Dub', desc: 'Natural pulse' },
                { id: 'gentle', label: 'Gentle', desc: 'Soft flutter' },
                { id: 'strong', label: 'Deep', desc: 'Firm beat' },
                {
                  id: 'custom',
                  label: savedCustomPattern ? 'Custom Beat' : 'Custom',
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
                    className="glass-press p-3.5 rounded-[18px] text-left transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: isSelected
                        ? 'color-mix(in srgb, var(--accent-soft) 55%, transparent)'
                        : 'rgba(255, 255, 255, 0.035)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-white/92">{preset.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 stroke-[2]" style={{ color: 'var(--accent)' }} />
                      )}
                    </div>
                    <span className="text-[11px] text-white/48 mt-0.5 block">{preset.desc}</span>
                  </button>
                );
              })}
            </div>

            {isRecordingPadOpen && (
              <div className="pt-3 space-y-4">
                <p className="text-[12px] text-white/55">Tap or hold to record your rhythm.</p>
                <div className="flex justify-center">
                  <button
                    type="button"
                    onPointerDown={handlePadPointerDown}
                    onPointerUp={handlePadPointerUp}
                    onPointerCancel={handlePadPointerUp}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`w-24 h-24 rounded-full liquid-glass flex flex-col items-center justify-center gap-1 select-none touch-none cursor-pointer transition-transform duration-150 ${
                      isPadPressed ? 'scale-92' : 'scale-100'
                    }`}
                  >
                    <Heart
                      className="w-7 h-7 stroke-[1.75]"
                      style={{
                        color: isPadPressed ? 'var(--accent)' : 'rgba(255,255,255,0.75)',
                        fill: isPadPressed ? 'var(--accent)' : 'none',
                      }}
                    />
                    <span className="text-[11px] text-white/62">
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
                      className="glass-press flex-1 py-2.5 px-3 rounded-full bg-white/[0.06] text-[12px] font-medium text-white/88 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 stroke-[1.75]" />
                      <span>{isPlayingPreview ? 'Playing' : 'Test'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveRecordedPattern}
                      className="glass-press flex-1 py-2.5 px-3 rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2]" />
                      <span>{saveNotice || 'Save'}</span>
                    </button>
                    {savedCustomPattern && (
                      <button
                        type="button"
                        onClick={handleDeleteCustomPattern}
                        aria-label="Delete custom pattern"
                        className="w-10 h-10 rounded-full bg-white/[0.05] flex items-center justify-center text-white/55 hover:text-white/90 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick Links, Leave Device & Delete Room */}
          <div className="space-y-2.5 pt-1">
            {onOpenCustomization && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomization();
                }}
                className="glass-press w-full py-3.5 px-4 min-h-[46px] rounded-full bg-white/[0.045] hover:bg-white/[0.08] text-[13px] font-medium text-white/88 cursor-pointer"
              >
                Mood &amp; Atmosphere
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNamesModal(true)}
              className="glass-press w-full py-3.5 px-4 min-h-[46px] rounded-full bg-white/[0.045] hover:bg-white/[0.08] text-[13px] font-medium text-white/88 cursor-pointer"
            >
              Edit Listener Names
            </button>

            {!confirmLeave ? (
              <button
                type="button"
                onClick={() => setConfirmLeave(true)}
                className="glass-press w-full py-3.5 px-4 min-h-[46px] rounded-full text-[13px] font-medium text-white/62 hover:text-white/92 flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 stroke-[1.75]" />
                <span>Leave room on this device</span>
              </button>
            ) : (
              <div className="liquid-glass-inner p-3.5 rounded-[20px] space-y-2.5">
                <p className="text-[12px] text-white/70 leading-relaxed text-center">
                  Your room, voice notes, and notes stay permanently saved. You can rejoin in one tap anytime.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="glass-press flex-1 py-2.5 min-h-[42px] rounded-full bg-white/[0.05] text-[12px] font-medium text-white/75 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveRoom}
                    className="glass-press flex-1 py-2.5 min-h-[42px] rounded-full bg-white/[0.14] text-[12px] font-medium text-white/94 cursor-pointer"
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
                className="glass-press w-full py-3 px-4 min-h-[44px] rounded-full text-[12px] font-medium text-rose-300/75 hover:text-rose-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Delete room permanently</span>
              </button>
            ) : (
              <div className="liquid-glass-inner p-4 rounded-[20px] space-y-3 border border-rose-400/25">
                <p className="text-[12px] text-rose-200 leading-relaxed">
                  This permanently deletes all room songs, likes, voice notes, drawings, and notes for both phones. Type <strong>DELETE ROOM</strong> to confirm.
                </p>
                <input
                  type="text"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder="DELETE ROOM"
                  className="w-full px-3.5 py-2.5 bg-black/40 rounded-[14px] font-mono text-[12px] text-white/94"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setDeleteTyped('');
                    }}
                    className="glass-press flex-1 py-2.5 min-h-[40px] rounded-full bg-white/[0.06] text-[12px] text-white/80 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || deleteTyped.trim() !== 'DELETE ROOM'}
                    onClick={handleDeleteRoom}
                    className="glass-press flex-1 py-2.5 min-h-[40px] rounded-full bg-rose-500/35 text-[12px] font-medium text-rose-100 disabled:opacity-35 cursor-pointer"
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
