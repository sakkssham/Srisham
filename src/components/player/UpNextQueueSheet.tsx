/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { Repeat, Repeat1, Shuffle, Volume2 } from 'lucide-react';
import type { TrackMetadata } from '../../lib/session-state.js';
import type { PlaybackMode } from '../../hooks/useSyncConnection.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
import { StaggerItem, StaggerList } from '../ui/MotionPrimitives.js';
import { ArtworkIllustration } from '../ArtworkIllustration.js';
import { formatDuration } from '../MusicBrowserModal.js';

interface UpNextQueueSheetProps {
  isOpen: boolean;
  onClose: () => void;
  currentTrack: TrackMetadata;
  playlist: TrackMetadata[];
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: Partial<PlaybackMode>) => void;
  onSelectTrack: (track: TrackMetadata) => void;
}

export const UpNextQueueSheet: React.FC<UpNextQueueSheetProps> = ({
  isOpen,
  onClose,
  currentTrack,
  playlist,
  playbackMode,
  onChangePlaybackMode,
  onSelectTrack,
}) => {
  const upcoming = useMemo(() => {
    if (playlist.length === 0) return [];
    const idx = playlist.findIndex(
      (t) => t.id === currentTrack.id || t.trackKey === currentTrack.trackKey
    );
    const ordered =
      idx >= 0 ? [...playlist.slice(idx + 1), ...playlist.slice(0, idx)] : playlist;
    return ordered.slice(0, 24);
  }, [playlist, currentTrack.id, currentTrack.trackKey]);

  const cycleRepeat = () => {
    const next =
      playbackMode.repeat === 'off'
        ? 'all'
        : playbackMode.repeat === 'all'
        ? 'one'
        : 'off';
    onChangePlaybackMode({ repeat: next });
  };

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Up next"
      subtitle={`${playlist.length} songs in this room`}
    >
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChangePlaybackMode({ shuffle: !playbackMode.shuffle })}
            aria-pressed={playbackMode.shuffle}
            className="surface-subtle glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: playbackMode.shuffle ? 'var(--accent-soft)' : undefined,
              borderColor: playbackMode.shuffle ? 'var(--accent-border)' : undefined,
              color: playbackMode.shuffle ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Shuffle className="h-4 w-4" strokeWidth={1.6} />
            <span>Shuffle {playbackMode.shuffle ? 'on' : 'off'}</span>
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode: ${playbackMode.repeat}`}
            className="surface-subtle glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: playbackMode.repeat !== 'off' ? 'var(--accent-soft)' : undefined,
              borderColor: playbackMode.repeat !== 'off' ? 'var(--accent-border)' : undefined,
              color: playbackMode.repeat !== 'off' ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            {playbackMode.repeat === 'one' ? (
              <Repeat1 className="h-4 w-4" strokeWidth={1.6} />
            ) : (
              <Repeat className="h-4 w-4" strokeWidth={1.6} />
            )}
            <span>
              Repeat {playbackMode.repeat === 'off' ? 'off' : playbackMode.repeat === 'one' ? 'one' : 'all'}
            </span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="type-label">Now playing</div>
          <div className="surface-subtle flex items-center gap-3 rounded-[12px] px-3 py-3">
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[12px] border border-white/10">
              <ArtworkIllustration
                albumArtUrl={currentTrack.albumArtUrl}
                title={currentTrack.title}
                artist={currentTrack.artist}
                className="h-full w-full"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Volume2 className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium" style={{ color: 'var(--accent)' }}>
                {currentTrack.title}
              </div>
              <div className="truncate text-[13px] text-white/62">{currentTrack.artist}</div>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="type-label">
            {playbackMode.shuffle ? 'In shuffle pool' : 'Coming up'}
          </div>
          <StaggerList className="snap-y snap-proximity divide-y divide-white/8">
            {upcoming.map((track, idx) => (
              <StaggerItem key={track.trackKey || track.id} index={idx} className="snap-start">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTrack(track);
                    onClose();
                  }}
                  className="glass-press flex min-h-[60px] w-full cursor-pointer items-center justify-between gap-3 py-3 text-left hover:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-[12px] border border-white/10">
                      <ArtworkIllustration
                        albumArtUrl={track.albumArtUrl}
                        title={track.title}
                        artist={track.artist}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-medium text-white">
                        {track.title}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-white/62">{track.artist}</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-[13px] tabular-nums text-white/38">
                    {formatDuration(track.durationMs)}
                  </span>
                </button>
              </StaggerItem>
            ))}
          </StaggerList>
        </div>
      </div>
    </LiquidGlassSheet>
  );
};
