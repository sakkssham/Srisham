/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Upload,
  Image as ImageIcon,
  RotateCcw,
  Check,
  AlertCircle,
} from 'lucide-react';
import type { UserIdentity } from '../../lib/session-state.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
import { getInMemorySessionToken } from '../../lib/api-client.js';
import { auth } from '../../lib/firebase.js';
import { saveRoomVoiceNote } from '../../lib/firestore-rooms.js';

interface VoiceNoteCreatorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  roomId?: string | null;
  myIdentity: UserIdentity;
  listenerNames: { SAKSHAM: string; HER: string };
  onCreated: () => void;
}

const MAX_DURATION_SEC = 300; // 5 minutes
const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore
    }
  }
  return '';
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Center-crops an image file to a 1024x1024 square JPEG on an HTML canvas.
 * Re-encoding through canvas automatically strips EXIF/location metadata.
 */
async function processSquareCoverJpeg(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image'));
      el.src = objectUrl;
    });

    const size = Math.min(1024, Math.max(512, Math.min(img.naturalWidth, img.naturalHeight)));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - minSide) / 2);
    const sy = Math.floor((img.naturalHeight - minSide) / 2);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image encode failed'))),
        'image/jpeg',
        0.86
      );
    });

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const VoiceNoteCreatorSheet: React.FC<VoiceNoteCreatorSheetProps> = ({
  isOpen,
  onClose,
  roomId,
  myIdentity,
  listenerNames,
  onCreated,
}) => {
  const [sourceMode, setSourceMode] = useState<'record' | 'upload'>('record');

  // Recording state
  const [recordState, setRecordState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioFilename, setAudioFilename] = useState<string>('voice-note.m4a');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [detectedDurationMs, setDetectedDurationMs] = useState<number>(0);

  // Cover state
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  // Metadata state
  const [title, setTitle] = useState<string>('');
  const [creditMode, setCreditMode] = useState<'SAKSHAM' | 'HER' | 'BOTH' | 'CUSTOM'>(
    myIdentity === 'HER' ? 'HER' : 'SAKSHAM'
  );
  const [customCredit, setCustomCredit] = useState<string>('');

  // Upload progress & errors
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number>(0);
  const meterCtxRef = useRef<AudioContext | null>(null);

  const stopRecordingHardware = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = 0;
    }
    if (meterCtxRef.current) {
      meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const resetAll = useCallback(() => {
    stopRecordingHardware();
    recorderRef.current = null;
    chunksRef.current = [];
    setRecordState('idle');
    setElapsedSec(0);
    setAudioBlob(null);
    setDetectedDurationMs(0);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(null);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverPreviewUrl(null);
    setCoverBlob(null);
    setTitle('');
    setCustomCredit('');
    setCreditMode(myIdentity === 'HER' ? 'HER' : 'SAKSHAM');
    setUploadProgress(0);
    setUploading(false);
    setError(null);
  }, [stopRecordingHardware, audioPreviewUrl, coverPreviewUrl, myIdentity]);

  useEffect(() => {
    if (!isOpen) {
      resetAll();
    }
    return () => {
      stopRecordingHardware();
    };
  }, [isOpen]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    stopRecordingHardware();
  }, [stopRecordingHardware]);

  const startRecording = async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser. Switch to Upload File.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Audio recording is unavailable here. Switch to Upload File.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickSupportedRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm';
        setAudioBlob(blob);
        setAudioFilename(`voice-note.${ext}`);
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        const url = URL.createObjectURL(blob);
        setAudioPreviewUrl(url);
        setRecordState('ready');
      };

      // Live level meter via temporary mic-only AudioContext
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          meterCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const updateMeter = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            setMicLevel(Math.min(1, rms * 3.5));
            meterRafRef.current = requestAnimationFrame(updateMeter);
          };
          meterRafRef.current = requestAnimationFrame(updateMeter);
        }
      } catch {
        // meter is purely decorative
      }

      recorder.start(250);
      setElapsedSec(0);
      setRecordState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          setDetectedDurationMs(next * 1000);
          if (next >= MAX_DURATION_SEC) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      stopRecordingHardware();
      if (err?.name === 'NotAllowedError') {
        setError('Microphone permission was denied. Allow mic access or upload an audio file.');
      } else {
        setError('Could not access microphone.');
      }
    }
  };

  const togglePauseRecording = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setRecordState('paused');
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (rec.state === 'paused') {
      rec.resume();
      setRecordState('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          setDetectedDurationMs(next * 1000);
          if (next >= MAX_DURATION_SEC) stopRecording();
          return next;
        });
      }, 1000);
    }
  };

  const handleSelectAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setError('Audio file is larger than 15 MB.');
      return;
    }

    setAudioBlob(file);
    setAudioFilename(file.name || 'voice-note.m4a');
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    const url = URL.createObjectURL(file);
    setAudioPreviewUrl(url);
    setRecordState('ready');

    if (!title.trim()) {
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(base.slice(0, 60));
    }

    // Read duration via temporary audio metadata
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        if (probe.duration > MAX_DURATION_SEC + 5) {
          setError('Audio must be 5 minutes or shorter.');
          setAudioBlob(null);
          setRecordState('idle');
        } else {
          setDetectedDurationMs(Math.round(probe.duration * 1000));
        }
      }
    };
  };

  const handleSelectCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { blob, previewUrl } = await processSquareCoverJpeg(file);
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
      setCoverBlob(blob);
      setCoverPreviewUrl(previewUrl);
    } catch {
      setError('Could not process cover photo. Try a JPEG or PNG image.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!audioBlob) {
      setError('Record a voice note or choose an audio file first.');
      return;
    }
    if (!title.trim()) {
      setError('Give your voice note a title.');
      return;
    }
    if (creditMode === 'CUSTOM' && !customCredit.trim()) {
      setError('Enter a custom credit name.');
      return;
    }

    setUploading(true);
    setUploadProgress(5);

    try {
      const uid = auth.currentUser?.uid;
      if (roomId && uid) {
        const resolvedCredit =
          creditMode === 'CUSTOM'
            ? customCredit.trim().slice(0, 24)
            : creditMode === 'BOTH'
            ? `${listenerNames.SAKSHAM} & ${listenerNames.HER}`
            : creditMode === 'HER'
            ? listenerNames.HER
            : listenerNames.SAKSHAM;

        await saveRoomVoiceNote({
          roomId,
          uid,
          uploadedBy: myIdentity,
          title: title.trim().slice(0, 60),
          credit: resolvedCredit,
          creditMode,
          durationMs: Math.max(1000, detectedDurationMs || elapsedSec * 1000),
          audioBlob,
          coverBlob,
          onProgress: (pct) => setUploadProgress(pct),
        });
        onCreated();
        onClose();
        return;
      }

      const form = new FormData();
      form.append('audio', audioBlob, audioFilename);
      if (coverBlob) {
        form.append('cover', coverBlob, 'cover.jpg');
      }
      form.append('title', title.trim().slice(0, 60));
      form.append('creditMode', creditMode);
      if (creditMode === 'CUSTOM') {
        form.append('customCredit', customCredit.trim().slice(0, 24));
      }
      form.append('durationMs', String(Math.max(1000, detectedDurationMs || elapsedSec * 1000)));

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/voice');
        xhr.withCredentials = true;
        const token = getInMemorySessionToken();
        if (token) {
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.min(92, Math.round((ev.loaded / ev.total) * 90));
            setUploadProgress(pct);
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            setUploadProgress(100);
            resolve();
          } else {
            let msg = 'Upload failed';
            try {
              const parsed = JSON.parse(xhr.responseText);
              if (parsed?.error) msg = parsed.error;
            } catch {
              // ignore
            }
            reject(new Error(msg));
          }
        };

        xhr.onerror = () => reject(new Error('Network error while uploading'));
        xhr.send(form);
      });

      onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not upload voice note');
      setUploading(false);
    }
  };

  const creditLabelPreview =
    creditMode === 'SAKSHAM'
      ? listenerNames.SAKSHAM || 'Him'
      : creditMode === 'HER'
      ? listenerNames.HER || 'Her'
      : creditMode === 'BOTH'
      ? `${listenerNames.SAKSHAM || 'Him'} & ${listenerNames.HER || 'Her'}`
      : customCredit.trim() || 'Custom';

  const initials = (title.trim() || creditLabelPreview)
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="New Voice Note"
      subtitle="Record or upload a private song or message (max 5 min, 15 MB)"
    >
      <form onSubmit={handleUpload} className="space-y-5">
        {error && (
          <div
            role="alert"
            className="liquid-glass-inner px-3.5 py-2.5 rounded-[16px] text-[12px] text-rose-300 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Record vs Upload segmented control */}
        <div className="liquid-glass-inner flex items-center gap-1 p-1 rounded-full">
          <button
            type="button"
            disabled={recordState === 'recording' || recordState === 'paused'}
            onClick={() => {
              setSourceMode('record');
              setError(null);
            }}
            className="glass-press flex-1 py-2 min-h-[40px] rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background:
                sourceMode === 'record'
                  ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, color-mix(in srgb, var(--accent-soft) 65%, rgba(255,255,255,0.08)) 100%)'
                  : 'transparent',
              color: sourceMode === 'record' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Record</span>
          </button>
          <button
            type="button"
            disabled={recordState === 'recording' || recordState === 'paused'}
            onClick={() => {
              setSourceMode('upload');
              setError(null);
            }}
            className="glass-press flex-1 py-2 min-h-[40px] rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background:
                sourceMode === 'upload'
                  ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, color-mix(in srgb, var(--accent-soft) 65%, rgba(255,255,255,0.08)) 100%)'
                  : 'transparent',
              color: sourceMode === 'upload' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload file</span>
          </button>
        </div>

        {/* Record Panel */}
        {sourceMode === 'record' ? (
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13px] font-medium text-white/92">
                  {recordState === 'recording'
                    ? 'Recording…'
                    : recordState === 'paused'
                    ? 'Paused'
                    : recordState === 'ready'
                    ? 'Recording ready'
                    : 'Tap to record'}
                </div>
                <div className="text-[11px] tabular-nums text-white/50 mt-0.5">
                  {formatClock(elapsedSec)} / {formatClock(MAX_DURATION_SEC)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {recordState === 'idle' && (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="glass-press px-4 py-2.5 min-h-[44px] rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer"
                    style={{
                      background:
                        'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                      color: 'var(--accent-ink)',
                    }}
                  >
                    <Mic className="w-4 h-4" />
                    <span>Start</span>
                  </button>
                )}

                {(recordState === 'recording' || recordState === 'paused') && (
                  <>
                    <button
                      type="button"
                      onClick={togglePauseRecording}
                      aria-label={recordState === 'paused' ? 'Resume recording' : 'Pause recording'}
                      className="w-11 h-11 rounded-full bg-white/[0.10] text-white/92 flex items-center justify-center cursor-pointer"
                    >
                      {recordState === 'paused' ? (
                        <Play className="w-4 h-4 fill-current" />
                      ) : (
                        <Pause className="w-4 h-4 fill-current" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      aria-label="Stop recording"
                      className="w-11 h-11 rounded-full bg-rose-500/85 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  </>
                )}

                {recordState === 'ready' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioBlob(null);
                      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
                      setAudioPreviewUrl(null);
                      setElapsedSec(0);
                      setRecordState('idle');
                    }}
                    className="px-3.5 py-2 min-h-[40px] rounded-full bg-white/[0.08] text-[12px] text-white/86 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Re-record</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live level meter */}
            {(recordState === 'recording' || recordState === 'paused') && (
              <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${Math.max(4, Math.round(micLevel * 100))}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
            )}

            {/* Preview playback */}
            {audioPreviewUrl && (
              <audio controls src={audioPreviewUrl} className="w-full h-10" />
            )}
          </div>
        ) : (
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
            <label className="flex flex-col items-center justify-center gap-2 py-5 px-4 rounded-[16px] border border-dashed border-white/20 hover:border-white/35 cursor-pointer text-center">
              <Upload className="w-5 h-5 text-white/60" />
              <span className="text-[13px] font-medium text-white/90">
                {audioBlob ? audioFilename : 'Choose audio file (MP3, M4A, WAV, OGG, WebM)'}
              </span>
              <span className="text-[11px] text-white/48">Up to 15 MB · Max 5 minutes</span>
              <input
                type="file"
                accept="audio/*"
                onChange={handleSelectAudioFile}
                className="sr-only"
              />
            </label>
            {audioPreviewUrl && (
              <audio controls src={audioPreviewUrl} className="w-full h-10" />
            )}
          </div>
        )}

        {/* Cover & Title */}
        <div className="flex items-start gap-4">
          <label className="relative w-20 h-20 rounded-[18px] overflow-hidden shrink-0 cursor-pointer ring-1 ring-white/18 group">
            {coverPreviewUrl ? (
              <img
                src={coverPreviewUrl}
                alt="Cover preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex flex-col items-center justify-center text-white/90"
                style={{
                  background:
                    'linear-gradient(145deg, color-mix(in srgb, var(--accent) 45%, #161820) 0%, #0d0e13 100%)',
                }}
              >
                <span className="text-[18px] font-semibold tracking-tight">{initials || 'VN'}</span>
                <span className="text-[9px] text-white/60 mt-0.5 flex items-center gap-0.5">
                  <ImageIcon className="w-2.5 h-2.5" /> Cover
                </span>
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handleSelectCoverFile}
              className="sr-only"
            />
          </label>

          <div className="flex-1 space-y-2 min-w-0">
            <label className="type-micro block">Title (required, max 60)</label>
            <input
              type="text"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Midnight guitar, Goodnight note…"
              className="liquid-glass-inner w-full px-3.5 py-2.5 min-h-[44px] rounded-[16px] text-[13px] text-white/94 placeholder:text-white/38"
            />
          </div>
        </div>

        {/* Credit Selector */}
        <div className="space-y-2.5">
          <label className="type-micro block">Credit</label>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'SAKSHAM', label: listenerNames.SAKSHAM || 'Him' },
                { id: 'HER', label: listenerNames.HER || 'Her' },
                { id: 'BOTH', label: 'Both' },
                { id: 'CUSTOM', label: 'Custom' },
              ] as const
            ).map((opt) => {
              const selected = creditMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCreditMode(opt.id)}
                  className="liquid-glass-inner glass-press py-2.5 px-2 min-h-[42px] rounded-[14px] text-[12px] font-medium truncate cursor-pointer"
                  style={{
                    background: selected
                      ? 'color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.1))'
                      : undefined,
                    color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {creditMode === 'CUSTOM' && (
            <input
              type="text"
              maxLength={24}
              value={customCredit}
              onChange={(e) => setCustomCredit(e.target.value)}
              placeholder="Custom credit (max 24 chars)"
              className="liquid-glass-inner w-full px-3.5 py-2.5 min-h-[44px] rounded-[16px] text-[13px] text-white/94 placeholder:text-white/38"
            />
          )}
        </div>

        {/* Upload progress */}
        {uploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-white/62">
              <span>{uploadProgress >= 92 ? 'Processing for iPhone & Android…' : 'Uploading…'}</span>
              <span className="tabular-nums">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{ width: `${uploadProgress}%`, background: 'var(--accent)' }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading || !audioBlob || !title.trim()}
          className="glass-press w-full py-3.5 px-5 min-h-[48px] rounded-full text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          style={{
            background:
              'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
            color: 'var(--accent-ink)',
            boxShadow: '0 8px 24px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
          }}
        >
          <Check className="w-4 h-4 stroke-[2]" />
          <span>{uploading ? 'Saving voice note…' : 'Save & share in room'}</span>
        </button>
      </form>
    </LiquidGlassSheet>
  );
};
