/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { RotateCcw, Check, Heart, Play, Trash2 } from 'lucide-react';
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

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  pairingSecret: string;
  onUpdateIdentity: (identity: UserIdentity) => void;
  onResetSession: () => void;
  onOpenCustomization?: () => void;
  listenerNames?: {
    SAKSHAM: string;
    HER: string;
  };
  onUpdateListenerNames?: (names: { SAKSHAM: string; HER: string }) => void;
  onResetListenerNames?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  myIdentity,
  pairingSecret,
  onUpdateIdentity,
  onResetSession,
  onOpenCustomization,
  listenerNames = { SAKSHAM: 'Him', HER: 'Her' },
  onUpdateListenerNames,
  onResetListenerNames,
}) => {
  const [copied, setCopied] = useState(false);
  const [showNamesModal, setShowNamesModal] = useState(false);
  const [activePatternMode, setActiveModeState] = useState<VibrationPatternMode>('physiological');
  const [savedCustomPattern, setSavedCustomPattern] = useState<number[] | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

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

  useEffect(() => {
    if (isOpen) {
      setActiveModeState(getActivePatternMode());
      setSavedCustomPattern(getSavedCustomPattern());
      setIsRecording(false);
      setIsPadPressed(false);
      setRecordedSegments([]);
      setIsPlayingPreview(false);
      setSaveNotice(null);
      setConfirmReset(false);
    }
  }, [isOpen]);

  const handleCopySecret = () => {
    navigator.clipboard.writeText(pairingSecret);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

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
    if (!isRecording) {
      handleStartRecordingSession();
    }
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
    playbackTimerRef.current = window.setTimeout(() => {
      setIsPlayingPreview(false);
    }, totalDuration + 100);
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

  return (
    <>
      <LiquidGlassSheet
        isOpen={isOpen}
        onClose={onClose}
        title="Settings"
        subtitle="Identity, pairing & tactile haptics"
      >
        <div className="space-y-8 pb-3">
          {/* Active Device Identity */}
          <div className="space-y-3">
            <span className="type-micro block">This Phone</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'SAKSHAM' as UserIdentity, label: `${listenerNames?.SAKSHAM || 'Him'} · Android` },
                  { id: 'HER' as UserIdentity, label: `${listenerNames?.HER || 'Her'} · iPhone` },
                ] as const
              ).map((item) => {
                const isSelected = myIdentity === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateIdentity(item.id)}
                    className="glass-press py-3 px-4 min-h-[46px] rounded-[18px] text-[13px] font-medium transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected
                        ? 'color-mix(in srgb, var(--accent-soft) 58%, transparent)'
                        : 'rgba(255, 255, 255, 0.04)',
                      color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Heartbeat Haptic Pattern */}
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
                <p className="text-[12px] text-white/55">
                  Tap or hold to record your rhythm.
                </p>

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

          {/* Shared Pairing Secret */}
          <div className="space-y-2.5">
            <span className="type-micro block">Pairing Key</span>
            <div className="flex items-center gap-2 rounded-full bg-white/[0.045] pl-4 pr-1.5 py-1.5">
              <span className="font-mono text-[12px] text-white/75 flex-1 truncate select-all">
                {pairingSecret}
              </span>
              <button
                type="button"
                onClick={handleCopySecret}
                className="glass-press px-4 py-2 min-h-[36px] rounded-full bg-white/[0.08] text-[12px] font-medium text-white/90 cursor-pointer"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Quick Links & Reset (No window.confirm dialog) */}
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

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="glass-press w-full py-3.5 px-4 min-h-[46px] rounded-full text-[13px] font-medium text-white/50 hover:text-rose-300 flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 stroke-[1.75]" />
                <span>Reset local pairing</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="glass-press flex-1 py-3 min-h-[44px] rounded-full bg-white/[0.05] text-[12px] font-medium text-white/75 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetSession();
                    onClose();
                  }}
                  className="glass-press flex-1 py-3 min-h-[44px] rounded-full bg-rose-500/25 text-[12px] font-medium text-rose-200 cursor-pointer"
                >
                  Confirm reset
                </button>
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
