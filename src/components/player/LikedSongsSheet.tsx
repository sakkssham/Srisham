/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Heart, Play, Shuffle, X } from 'lucide-react';
import type { TrackMetadata, UserIdentity } from '../../lib/session-state.js';
import type { RoomLikesState } from '../../hooks/useRoomMediaData.js';
import { LiquidGlassSheet } from '../ui/LiquidGlassSheet.js';
import { StaggerItem, StaggerList } from '../ui/MotionPrimitives.js';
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
      title="Liked songs"
      subtitle="Saved together in this room"
    >
      <div className="space-y-5">
        <div className="surface-subtle flex items-center gap-1 rounded-full p-1">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="relative flex-1 min-h-[44px] cursor-pointer whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-medium transition-colors"
                style={{
                  color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {selected && (
                  <motion.span
                    layoutId="liked-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-white/12"
                  />
                )}
                <span className="relative z-10">
                  {tab.label} ({tab.count})
                </span>
              </button>
            );
          })}
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handlePlayAll(false)}
              className="glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-[13px] font-medium text-[#09090B]"
            >
              <Play className="h-4 w-4 fill-current" strokeWidth={1.6} />
              <span>Play all</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayAll(true)}
              className="surface-subtle glass-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white"
            >
              <Shuffle className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              <span>Shuffle</span>
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="surface-subtle flex h-12 w-12 items-center justify-center rounded-full text-white/50">
              <Heart className="h-5 w-5" strokeWidth={1.6} />
            </div>
            <p className="max-w-[260px] text-[13px] text-white/62">
              {activeTab === 'both'
                ? 'Songs you both like appear here automatically.'
                : 'No liked songs yet. Tap the heart beside any song to save it.'}
            </p>
          </div>
        ) : (
          <StaggerList className="snap-y snap-proximity divide-y divide-white/8">
            {items.map((item, idx) => {
              const track = toTrackMetadata(item);
              const isCurrent =
                currentTrackId === track.id || currentTrackId === item.trackKey;

              return (
                <StaggerItem
                  key={item.trackKey}
                  index={idx}
                  className={`snap-start flex min-h-[64px] items-center justify-between gap-2 py-2.5 ${
                    isCurrent ? 'rounded-[12px] bg-white/[0.04] px-2.5' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPlayTrack(track);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[12px] border border-white/10">
                      <ArtworkIllustration
                        albumArtUrl={item.albumArtUrl}
                        title={item.title}
                        artist={item.artist}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <div
                        className="truncate text-[15px] font-medium"
                        style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                      >
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-white/62">
                        {item.artist} · {formatDuration(item.durationMs)}
                      </div>
                    </div>
                  </button>

                  {item.canRemove && (
                    <button
                      type="button"
                      onClick={() => onToggleLike(track)}
                      aria-label={`Remove ${item.title} from your likes`}
                      className="flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white/50 hover:bg-white/6 hover:text-white"
                    >
                      <X className="h-4 w-4" strokeWidth={1.6} />
                    </button>
                  )}
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
      </div>
    </LiquidGlassSheet>
  );
};
