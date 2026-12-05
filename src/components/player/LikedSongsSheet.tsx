/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Heart, Play, Shuffle, X } from 'lucide-react';
import type { TrackMetadata, UserIdentity } from '../../lib/session-state.js';
import type { RoomLikesState } from '../../hooks/useRoomMediaData.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
import { ArtworkIllustration } from '../ArtworkIllustration.js';
import { formatDuration } from '../MusicBrowserModal.js';

interface LikedSongsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  listenerNames: { SAKSHAM: string; HER: string };
  currentTrackId: string;
  likesState: RoomLikesState;
  onPlayTrack: (track: TrackMetadata) => void;
  onToggleLike: (track: TrackMetadata) => void;
  onPlayShuffled?: (tracks: TrackMetadata[]) => void;
}

type LikeTab = 'both' | 'SAKSHAM' | 'HER';

export const LikedSongsSheet: React.FC<LikedSongsSheetProps> = ({
  isOpen,
  onClose,
  myIdentity,
  listenerNames,
  currentTrackId,
  likesState,
  onPlayTrack,
  onToggleLike,
  onPlayShuffled,
}) => {
  const [activeTab, setActiveTab] = useState<LikeTab>('both');

  const items = useMemo(() => {
    if (activeTab === 'both') {
      return likesState.both.map((item) => ({
        trackKey: item.trackKey,
        title: item.title,
        artist: item.artist,
        durationMs: item.durationMs,
        albumArtUrl: item.albumArtUrl,
        canRemove: true,
      }));
    }
    return (likesState.bySlot[activeTab] || []).map((item) => ({
      trackKey: item.trackKey,
      title: item.title,
      artist: item.artist,
      durationMs: item.durationMs,
      albumArtUrl: item.albumArtUrl,
      canRemove: activeTab === myIdentity,
    }));
  }, [activeTab, likesState, myIdentity]);

  const toTrackMetadata = (item: {
    trackKey: string;
    title: string;
    artist: string;
    durationMs: number;
    albumArtUrl: string;
  }): TrackMetadata => {
    const isVoice = item.trackKey.startsWith('voice:');
    const cleanId = item.trackKey.startsWith('builtin:')
      ? item.trackKey.slice('builtin:'.length)
      : item.trackKey;
    return {
      id: cleanId,
      trackKey: item.trackKey,
      title: item.title,
      artist: item.artist,
      durationMs: item.durationMs || 180000,
      albumArtUrl: item.albumArtUrl,
      sourceType: isVoice ? 'voice' : 'stream',
      isVoiceNote: isVoice,
    };
  };

  const handlePlayAll = (shuffled: boolean) => {
    if (items.length === 0) return;
    const tracks = items.map(toTrackMetadata);
    if (shuffled) {
      const pick = tracks[Math.floor(Math.random() * tracks.length)];
      if (onPlayShuffled) {
        onPlayShuffled(tracks);
      } else {
        onPlayTrack(pick);
      }
    } else {
      onPlayTrack(tracks[0]);
    }
    onClose();
  };

  const tabs: { id: LikeTab; label: string; count: number }[] = [
    { id: 'both', label: 'Both', count: likesState.both.length },
    { id: 'SAKSHAM', label: listenerNames.SAKSHAM || 'Him', count: likesState.bySlot.SAKSHAM.length },
    { id: 'HER', label: listenerNames.HER || 'Her', count: likesState.bySlot.HER.length },
  ];

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Liked Songs"
      subtitle="Saved together in this room"
    >
      <div className="space-y-4">
        {/* Segmented tabs: Both · Him · Her */}
        <div className="liquid-glass-inner flex items-center gap-1 p-1 rounded-full">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="glass-press flex-1 px-3 py-2 min-h-[40px] rounded-full text-[12px] font-medium whitespace-nowrap cursor-pointer transition-all"
                style={{
                  background: selected
                    ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, color-mix(in srgb, var(--accent-soft) 65%, rgba(255,255,255,0.08)) 100%)'
                    : 'transparent',
                  color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {/* Play All / Shuffle */}
        {items.length > 0 && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handlePlayAll(false)}
              className="glass-press flex-1 py-2.5 px-4 min-h-[44px] rounded-full text-[12px] font-medium flex items-center justify-center gap-2 cursor-pointer"
              style={{
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                color: 'var(--accent-ink)',
              }}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play all</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayAll(true)}
              className="liquid-glass-inner glass-press flex-1 py-2.5 px-4 min-h-[44px] rounded-full text-[12px] font-medium text-white/90 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 stroke-[1.75]" style={{ color: 'var(--accent)' }} />
              <span>Shuffle</span>
            </button>
          </div>
        )}

        {/* List */}
        {items.length === 0 ? (
          <div className="py-12 flex flex-col items-center text-center gap-3">
            <div className="liquid-glass-inner w-12 h-12 rounded-full flex items-center justify-center text-white/44">
              <Heart className="w-5 h-5 stroke-[1.5]" />
            </div>
            <p className="text-[13px] text-white/64 max-w-[260px]">
              {activeTab === 'both'
                ? 'Songs you both like appear here automatically.'
                : 'No liked songs yet. Tap the heart beside any song to save it.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {items.map((item) => {
              const track = toTrackMetadata(item);
              const isCurrent =
                currentTrackId === track.id || currentTrackId === item.trackKey;

              return (
                <div
                  key={item.trackKey}
                  className={`flex items-center justify-between gap-2 px-3 py-2 min-h-[60px] rounded-[18px] transition-colors ${
                    isCurrent ? 'liquid-glass-inner' : 'hover:bg-white/[0.045]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPlayTrack(track);
                      onClose();
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-[12px] overflow-hidden shrink-0 ring-1 ring-white/15">
                      <ArtworkIllustration
                        albumArtUrl={item.albumArtUrl}
                        title={item.title}
                        artist={item.artist}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <div
                        className="text-[14px] font-medium truncate"
                        style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                      >
                        {item.title}
                      </div>
                      <div className="text-[12px] text-white/58 truncate mt-0.5">
                        {item.artist} · {formatDuration(item.durationMs)}
                      </div>
                    </div>
                  </button>

                  {item.canRemove && (
                    <button
                      type="button"
                      onClick={() => onToggleLike(track)}
                      aria-label={`Remove ${item.title} from your likes`}
                      className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.08] text-white/55 hover:text-white/92 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4 stroke-[1.75]" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </LiquidGlassSheet>
  );
};
