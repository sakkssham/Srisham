/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Heart, Mic, Plus, Trash2, Volume2 } from 'lucide-react';
import type { TrackMetadata, UserIdentity } from '../../lib/session-state.js';
import type { RoomVoiceNoteItem } from '../../hooks/useRoomMediaData.js';
import { VoiceNoteCreatorSheet } from './VoiceNoteCreatorSheet.js';
import { formatDuration } from '../MusicBrowserModal.js';

interface VoiceNotesTabProps {
  roomId?: string | null;
  myIdentity: UserIdentity;
  listenerNames: { SAKSHAM: string; HER: string };
  currentTrackId: string;
  voiceNotes: RoomVoiceNoteItem[];
  storageUsedBytes: number;
  storageLimitBytes: number;
  loading: boolean;
  isLikedByMe: (track: TrackMetadata) => boolean;
  onPlayTrack: (track: TrackMetadata) => void;
  onToggleLike: (track: TrackMetadata) => void;
  onDeleteVoiceNote: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshVoiceNotes: () => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getInitials(title: string): string {
  return (
    title
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'VN'
  );
}

export const VoiceNotesTab: React.FC<VoiceNotesTabProps> = ({
  roomId,
  myIdentity,
  listenerNames,
  currentTrackId,
  voiceNotes,
  storageUsedBytes,
  storageLimitBytes,
  loading,
  isLikedByMe,
  onPlayTrack,
  onToggleLike,
  onDeleteVoiceNote,
  onRefreshVoiceNotes,
}) => {
  const [showCreator, setShowCreator] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const usagePct = Math.min(
    100,
    Math.round((storageUsedBytes / Math.max(1, storageLimitBytes)) * 100)
  );

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    await onDeleteVoiceNote(id);
    setDeletingId(null);
    setConfirmDeleteId(null);
  };

  return (
    <div className="space-y-4">
      {/* Header action + Storage bar */}
      <div className="liquid-glass-inner p-4 rounded-[22px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-white/88">Room voice notes</span>
            <span className="text-white/52 tabular-nums">
              {formatMb(storageUsedBytes)} / {formatMb(storageLimitBytes)}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${usagePct}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreator(true)}
          className="glass-press px-4 py-2.5 min-h-[44px] rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          style={{
            background:
              'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
            color: 'var(--accent-ink)',
            boxShadow: '0 6px 18px -6px var(--glow)',
          }}
        >
          <Plus className="w-4 h-4 stroke-[2]" />
          <span>New voice note</span>
        </button>
      </div>

      {/* List */}
      {loading && voiceNotes.length === 0 ? (
        <div className="space-y-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 p-3">
              <div className="w-12 h-12 rounded-[14px] skeleton-bar shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-1/2 skeleton-bar" />
                <div className="h-3 w-1/3 skeleton-bar" />
              </div>
            </div>
          ))}
        </div>
      ) : voiceNotes.length === 0 ? (
        <div className="py-12 flex flex-col items-center text-center gap-3">
          <div className="liquid-glass-inner w-12 h-12 rounded-full flex items-center justify-center text-white/46">
            <Mic className="w-5 h-5 stroke-[1.5]" />
          </div>
          <div className="space-y-1">
            <p className="text-[14px] font-medium text-white/84">No voice notes yet</p>
            <p className="text-[12px] text-white/52 max-w-[270px]">
              Record a song, guitar riff, or late-night message to listen together in sync.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {voiceNotes.map((vn) => {
            const isCurrent = currentTrackId === vn.track.id || currentTrackId === vn.trackKey;
            const liked = isLikedByMe(vn.track);
            const isConfirming = confirmDeleteId === vn.id;

            return (
              <div
                key={vn.id}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 min-h-[64px] rounded-[20px] transition-all ${
                  isCurrent ? 'liquid-glass-inner' : 'hover:bg-white/[0.045]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(vn.track)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="relative w-12 h-12 rounded-[14px] overflow-hidden shrink-0 ring-1 ring-white/15">
                    {vn.albumArtUrl ? (
                      <img
                        src={vn.albumArtUrl}
                        alt={vn.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center text-[13px] font-semibold text-white/90"
                        style={{
                          background:
                            'linear-gradient(145deg, color-mix(in srgb, var(--accent) 44%, #1a1d26) 0%, #0d0e13 100%)',
                        }}
                      >
                        {getInitials(vn.title)}
                      </div>
                    )}
                    {isCurrent && (
                      <div className="absolute inset-0 bg-black/52 flex items-center justify-center">
                        <Volume2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div
                      className="text-[14px] font-medium truncate"
                      style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {vn.title}
                    </div>
                    <div className="text-[12px] text-white/56 truncate mt-0.5">
                      {vn.credit} · {formatDuration(vn.durationMs)}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 min-h-[36px] rounded-full text-[11px] text-white/75 hover:bg-white/[0.08] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === vn.id}
                        onClick={() => handleConfirmDelete(vn.id)}
                        className="px-2.5 py-1.5 min-h-[36px] rounded-full text-[11px] font-medium bg-rose-500/85 text-white cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleLike(vn.track)}
                        aria-label={liked ? `Unlike ${vn.title}` : `Like ${vn.title}`}
                        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                      >
                        <Heart
                          className="w-4 h-4 stroke-[1.75]"
                          style={{
                            color: liked ? 'var(--accent)' : 'var(--text-tertiary)',
                            fill: liked ? 'var(--accent)' : 'transparent',
                          }}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(vn.id)}
                        aria-label={`Delete ${vn.title}`}
                        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.08] text-white/46 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 stroke-[1.75]" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <VoiceNoteCreatorSheet
        isOpen={showCreator}
        onClose={() => setShowCreator(false)}
        roomId={roomId}
        myIdentity={myIdentity}
        listenerNames={listenerNames}
        onCreated={onRefreshVoiceNotes}
      />
    </div>
  );
};
