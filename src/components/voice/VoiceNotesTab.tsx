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
import { RollingNumber, SkeletonList, StaggerItem, StaggerList } from '../ui/MotionPrimitives.js';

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
    <div className="space-y-7">
      <div className="surface-flat flex flex-col justify-between gap-4 rounded-[20px] p-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-white">Room voice notes</span>
            <span className="tabular-nums text-white/50">
              <RollingNumber value={formatMb(storageUsedBytes)} /> / {formatMb(storageLimitBytes)}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${usagePct}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreator(true)}
          className="glass-press flex min-h-[46px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-[13px] font-medium text-[#09090B] hover:bg-white/92"
        >
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          <span>New voice note</span>
        </button>
      </div>

      {loading && voiceNotes.length === 0 ? (
        <SkeletonList rows={3} />
      ) : voiceNotes.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-14 text-center">
          <div className="surface-flat flex h-12 w-12 items-center justify-center rounded-full text-white/50">
            <Mic className="h-5 w-5" strokeWidth={1.6} />
          </div>
          <div className="space-y-1.5">
            <p className="text-[15px] font-medium text-white">No voice notes yet</p>
            <p className="max-w-[280px] text-[13px] text-white/62">
              Record a song, guitar riff, or late-night message to listen together in sync.
            </p>
          </div>
        </div>
      ) : (
        <StaggerList className="snap-y snap-proximity divide-y divide-white/8">
          {voiceNotes.map((vn, idx) => {
            const isCurrent = currentTrackId === vn.track.id || currentTrackId === vn.trackKey;
            const liked = isLikedByMe(vn.track);
            const isConfirming = confirmDeleteId === vn.id;

            return (
              <StaggerItem
                key={vn.id}
                index={idx}
                className={`snap-start flex min-h-[72px] items-center justify-between gap-2 py-3 transition-colors ${
                  isCurrent ? 'rounded-[12px] bg-white/[0.04] px-3' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(vn.track)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] border border-white/10">
                    {vn.albumArtUrl ? (
                      <img
                        src={vn.albumArtUrl}
                        alt={vn.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#17171B] text-[13px] font-semibold text-white">
                        {getInitials(vn.title)}
                      </div>
                    )}
                    {isCurrent && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                        <Volume2 className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div
                      className="truncate text-[15px] font-medium"
                      style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {vn.title}
                    </div>
                    <div className="mt-0.5 truncate text-[13px] text-white/62">
                      {vn.credit} · {formatDuration(vn.durationMs)}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[44px] cursor-pointer rounded-full px-3.5 py-2 text-[13px] text-white/75 hover:bg-white/8"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === vn.id}
                        onClick={() => handleConfirmDelete(vn.id)}
                        className="min-h-[44px] cursor-pointer rounded-full bg-rose-500/85 px-3.5 py-2 text-[13px] font-medium text-white"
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
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full hover:bg-white/6"
                      >
                        <Heart
                          className="h-4 w-4"
                          strokeWidth={1.6}
                          style={{
                            color: liked ? 'var(--accent)' : 'var(--text-muted)',
                            fill: liked ? 'var(--accent)' : 'transparent',
                          }}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(vn.id)}
                        aria-label={`Delete ${vn.title}`}
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/46 hover:bg-white/6 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                      </button>
                    </>
                  )}
                </div>
              </StaggerItem>
            );
          })}
        </StaggerList>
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
