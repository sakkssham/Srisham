/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { Repeat, Repeat1, Shuffle, Volume2 } from 'lucide-react';
import type { TrackMetadata } from '../../lib/session-state.js';
import type { PlaybackMode } from '../../hooks/useSyncConnection.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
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
      title="Up Next"
      subtitle={`${playlist.length} songs in this room`}
    >
      <div className="space-y-4">
        {/* Shuffle & Repeat Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onChangePlaybackMode({ shuffle: !playbackMode.shuffle })}
            aria-pressed={playbackMode.shuffle}
            className="liquid-glass-inner glass-press flex-1 py-2.5 px-4 min-h-[44px] rounded-full text-[12px] font-medium flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background: playbackMode.shuffle
                ? 'color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.08))'
                : undefined,
              color: playbackMode.shuffle ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Shuffle className="w-3.5 h-3.5 stroke-[1.75]" />
            <span>Shuffle {playbackMode.shuffle ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode: ${playbackMode.repeat}`}
            className="liquid-glass-inner glass-press flex-1 py-2.5 px-4 min-h-[44px] rounded-full text-[12px] font-medium flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background:
                playbackMode.repeat !== 'off'
                  ? 'color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.08))'
                  : undefined,
              color: playbackMode.repeat !== 'off' ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            {playbackMode.repeat === 'one' ? (
              <Repeat1 className="w-3.5 h-3.5 stroke-[1.75]" />
            ) : (
              <Repeat className="w-3.5 h-3.5 stroke-[1.75]" />
            )}
            <span>
              Repeat {playbackMode.repeat === 'off' ? 'Off' : playbackMode.repeat === 'one' ? 'One' : 'All'}
            </span>
          </button>
        </div>

        {/* Now Playing */}
        <div className="space-y-1.5">
          <div className="type-micro">Now Playing</div>
          <div className="liquid-glass-inner px-3 py-2.5 rounded-[18px] flex items-center gap-3">
            <div className="relative w-11 h-11 rounded-[12px] overflow-hidden shrink-0 ring-1 ring-white/15">
              <ArtworkIllustration
                albumArtUrl={currentTrack.albumArtUrl}
                title={currentTrack.title}
                artist={currentTrack.artist}
                className="w-full h-full"
              />
              <div className="absolute inset-0 bg-black/48 flex items-center justify-center">
                <Volume2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium truncate" style={{ color: 'var(--accent)' }}>
                {currentTrack.title}
              </div>
              <div className="text-[12px] text-white/58 truncate">{currentTrack.artist}</div>
            </div>
          </div>
        </div>

        {/* Next in Queue */}
        <div className="space-y-1.5">
          <div className="type-micro">
            {playbackMode.shuffle ? 'In Shuffle Pool' : 'Coming Up'}
          </div>
          <div className="space-y-1">
            {upcoming.map((track) => (
              <button
                key={track.trackKey || track.id}
                type="button"
                onClick={() => {
                  onSelectTrack(track);
                  onClose();
                }}
                className="glass-press w-full flex items-center justify-between gap-3 px-3 py-2 min-h-[56px] rounded-[16px] hover:bg-white/[0.045] text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-[10px] overflow-hidden shrink-0 ring-1 ring-white/12">
                    <ArtworkIllustration
                      albumArtUrl={track.albumArtUrl}
                      title={track.title}
                      artist={track.artist}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-white/92 truncate">
                      {track.title}
                    </div>
                    <div className="text-[11px] text-white/55 truncate mt-0.5">{track.artist}</div>
                  </div>
                </div>
                <span className="text-[11px] tabular-nums text-white/44 shrink-0">
                  {formatDuration(track.durationMs)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </LiquidGlassSheet>
  );
};
