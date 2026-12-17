/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { TrackMetadata, UserIdentity } from '../lib/session-state.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import {
  Music,
  Play,
  Search,
  ExternalLink,
  Volume2,
  Heart,
  Plus,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Link as LinkIcon,
  ShieldCheck,
} from 'lucide-react';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { SkeletonList, StaggerItem, StaggerList } from './ui/MotionPrimitives.js';
import { ArtworkIllustration } from './ArtworkIllustration.js';
import { VoiceNotesTab } from './voice/VoiceNotesTab.js';
import { auth } from '../lib/firebase.js';
import { saveRoomAddedTrack } from '../lib/firestore-rooms.js';
import { LikedSongsSheet } from './player/LikedSongsSheet.js';
import type {
  RoomAddedTrack,
  RoomLikesState,
  RoomVoiceNoteItem,
} from '../hooks/useRoomMediaData.js';
import { apiJson } from '../lib/api-client.js';

interface ProviderSearchTrack {
  provider: 'jiosaavn';
  externalId: string;
  trackKey: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  audioUrl?: string;
}

interface MusicBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId?: string | null;
  myIdentity: UserIdentity;
  listenerNames: { SAKSHAM: string; HER: string };
  currentTrackId: string;
  isController: boolean;
  spotifyEnabled: boolean;
  addedTracks: RoomAddedTrack[];
  addedTrackKeySet: Set<string>;
  likesState: RoomLikesState;
  voiceNotes: RoomVoiceNoteItem[];
  voiceStorageUsedBytes: number;
  voiceStorageLimitBytes: number;
  loadingVoiceNotes: boolean;
  isLikedByMe: (track: TrackMetadata) => boolean;
  onSelectTrack: (track: TrackMetadata) => void;
  onToggleLike: (track: TrackMetadata) => void;
  onRemoveAddedTrack: (trackKey: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteVoiceNote: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshLibrary: () => void;
  onRefreshVoiceNotes: () => void;
  onOpenSpotifyConnect: () => void;
  variant?: 'page' | 'sheet' | 'panel';
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const MusicBrowserModal: React.FC<MusicBrowserModalProps> = ({
  isOpen,
  onClose,
  roomId,
  myIdentity,
  listenerNames,
  currentTrackId,
  spotifyEnabled,
  addedTracks,
  addedTrackKeySet,
  likesState,
  voiceNotes,
  voiceStorageUsedBytes,
  voiceStorageLimitBytes,
  loadingVoiceNotes,
  isLikedByMe,
  onSelectTrack,
  onToggleLike,
  onRemoveAddedTrack,
  onDeleteVoiceNote,
  onRefreshLibrary,
  onRefreshVoiceNotes,
  onOpenSpotifyConnect,
  variant = 'page',
}) => {
  const [activeTab, setActiveTab] = useState<'playlist' | 'voice' | 'search' | 'spotify'>('playlist');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLikedSheet, setShowLikedSheet] = useState(false);

  // Windowed rendering for smooth 60fps scrolling on mid-range phones
  const [visibleCount, setVisibleCount] = useState<number>(40);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Online Search tab state
  const [remoteQuery, setRemoteQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<ProviderSearchTrack[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [hasSearchedRemote, setHasSearchedRemote] = useState(false);
  const [addingTrackKey, setAddingTrackKey] = useState<string | null>(null);

  // Collapsible "Paste a link" inside Search tab
  const [showPasteLink, setShowPasteLink] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [customBusy, setCustomBusy] = useState(false);

  // If Spotify gets disabled, leave spotify tab cleanly
  useEffect(() => {
    if (!spotifyEnabled && activeTab === 'spotify') {
      setActiveTab('playlist');
    }
  }, [spotifyEnabled, activeTab]);

  // Combined Playlist tab: exact 83 built-in tracks first, then room-added tracks
  const mergedPlaylist = useMemo<TrackMetadata[]>(() => {
    return [...ROMANTIC_55_PLAYLIST, ...addedTracks];
  }, [addedTracks]);

  const filteredPlaylist = useMemo(() => {
    if (!searchQuery.trim()) return mergedPlaylist;
    const q = searchQuery.toLowerCase();
    return mergedPlaylist.filter(
      (track) => track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q)
    );
  }, [mergedPlaylist, searchQuery]);

  // Reset window size when search changes
  useEffect(() => {
    setVisibleCount(40);
  }, [searchQuery, activeTab]);

  // IntersectionObserver to progressively load remaining playlist rows without layout jank
  useEffect(() => {
    if (activeTab !== 'playlist') return;
    const el = sentinelRef.current;
    if (!el || visibleCount >= filteredPlaylist.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filteredPlaylist.length, prev + 36));
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, visibleCount, filteredPlaylist.length]);

  const handleChooseTrack = (track: TrackMetadata) => {
    onSelectTrack(track);
    if (variant === 'sheet') onClose();
  };

  // Online Search via server-side MusicProvider
  const runRemoteSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setRemoteResults([]);
      setRemoteError(null);
      setHasSearchedRemote(false);
      return;
    }

    setRemoteLoading(true);
    setRemoteError(null);
    setHasSearchedRemote(true);

    const { ok, data, error } = await apiJson<{ results: ProviderSearchTrack[]; error?: string }>(
      `/api/library/search?q=${encodeURIComponent(trimmed)}&limit=16`
    );

    setRemoteLoading(false);
    if (!ok) {
      setRemoteResults([]);
      setRemoteError(error || data?.error || 'Search is unavailable right now.');
      return;
    }

    setRemoteResults(Array.isArray(data?.results) ? data.results : []);
  };

  const handleAddRemoteTrack = async (item: ProviderSearchTrack) => {
    if (addedTrackKeySet.has(item.trackKey)) return;
    setAddingTrackKey(item.trackKey);
    const { ok, data, error } = await apiJson<{ track?: RoomAddedTrack }>('/api/library/added', {
      method: 'POST',
      body: JSON.stringify({
        provider: 'jiosaavn',
        externalId: item.externalId,
        title: item.title,
        artist: item.artist,
        durationMs: item.durationMs,
        albumArtUrl: item.albumArtUrl,
      }),
    });
    const uid = auth.currentUser?.uid;
    if (ok && roomId && uid) {
      await saveRoomAddedTrack(roomId, uid, {
        id: data?.track?.trackKey || item.trackKey,
        trackKey: data?.track?.trackKey || item.trackKey,
        provider: 'jiosaavn',
        externalId: item.externalId,
        title: data?.track?.title || item.title,
        artist: data?.track?.artist || item.artist,
        durationMs: data?.track?.durationMs || item.durationMs || 180000,
        albumArtUrl: data?.track?.albumArtUrl || item.albumArtUrl || '',
        sourceType: 'stream',
        audioUrl: data?.track?.audioUrl || item.audioUrl || '',
        genre: 'Added',
        isAdded: true,
        addedBy: myIdentity,
        addedAt: Date.now(),
      }).catch(() => {});
    }
    setAddingTrackKey(null);
    if (ok) {
      onRefreshLibrary();
    } else if (error) {
      setRemoteError(error);
    }
  };

  const handlePlayRemoteTrack = (item: ProviderSearchTrack) => {
    const track: TrackMetadata = {
      id: item.trackKey,
      trackKey: item.trackKey,
      title: item.title,
      artist: item.artist,
      durationMs: item.durationMs || 210000,
      albumArtUrl: item.albumArtUrl,
      sourceType: 'stream',
      audioUrl: item.audioUrl || '',
    };
    handleChooseTrack(track);
  };

  const handleAddOrPlayDirectLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);

    const url = customUrl.trim();
    if (!url) {
      setCustomError('Enter an HTTPS audio link.');
      return;
    }
    if (!url.startsWith('https://')) {
      setCustomError('Only secure https:// audio links are allowed.');
      return;
    }

    setCustomBusy(true);
    const { ok, data, error } = await apiJson<{
      track?: {
        trackKey: string;
        title: string;
        artist: string;
        durationMs: number;
        albumArtUrl: string;
        audioUrl: string;
      };
    }>('/api/library/added', {
      method: 'POST',
      body: JSON.stringify({
        provider: 'url',
        url,
        title: customTitle.trim() || 'Direct Audio Link',
        artist: customArtist.trim() || 'Direct Stream',
      }),
    });
    setCustomBusy(false);

    if (!ok || !data?.track) {
      setCustomError(error || 'This link could not be verified or played.');
      return;
    }

    const uid = auth.currentUser?.uid;
    if (roomId && uid) {
      await saveRoomAddedTrack(roomId, uid, {
        id: data.track.trackKey,
        trackKey: data.track.trackKey,
        provider: 'url',
        externalId: null,
        title: data.track.title,
        artist: data.track.artist,
        durationMs: data.track.durationMs,
        albumArtUrl: data.track.albumArtUrl,
        sourceType: 'stream',
        audioUrl: data.track.audioUrl,
        genre: 'Direct Link',
        isAdded: true,
        addedBy: myIdentity,
        addedAt: Date.now(),
      }).catch(() => {});
    }

    onRefreshLibrary();
    const savedTrack: TrackMetadata = {
      id: data.track.trackKey,
      trackKey: data.track.trackKey,
      title: data.track.title,
      artist: data.track.artist,
      durationMs: data.track.durationMs,
      albumArtUrl: data.track.albumArtUrl,
      sourceType: 'stream',
      audioUrl: data.track.audioUrl,
      isAdded: true,
    };
    setCustomUrl('');
    setCustomTitle('');
    setCustomArtist('');
    handleChooseTrack(savedTrack);
  };

  const tabs: { id: 'playlist' | 'voice' | 'search' | 'spotify'; label: string }[] = [
    { id: 'playlist', label: `Playlist (${mergedPlaylist.length})` },
    { id: 'voice', label: `Voice Notes${voiceNotes.length > 0 ? ` (${voiceNotes.length})` : ''}` },
    { id: 'search', label: 'Search' },
    ...(spotifyEnabled ? [{ id: 'spotify' as const, label: 'Spotify' }] : []),
  ];

  const likedCount = likesState.bySlot[myIdentity]?.length || 0;
  const bothLikedCount = likesState.both.length;

  const headerActions = (
    <button
      type="button"
      onClick={() => setShowLikedSheet(true)}
      aria-label="Open liked songs"
      className="surface-flat glass-press flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-medium text-white hover:border-white/14"
    >
      <Heart
        className="h-4 w-4"
        strokeWidth={1.6}
        style={{
          color: 'var(--accent)',
          fill: likedCount > 0 ? 'var(--accent)' : 'transparent',
        }}
      />
      <span>Liked{bothLikedCount > 0 ? ` · ${bothLikedCount}` : likedCount > 0 ? ` · ${likedCount}` : ''}</span>
    </button>
  );

  const visiblePlaylist = filteredPlaylist.slice(0, visibleCount);

  const content = (
    <div className="space-y-7">
      {/* Segmented Tab Control with shared-element pill morph */}
      <div className="surface-flat no-scrollbar flex items-center gap-1 overflow-x-auto rounded-full p-1">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="relative min-h-[42px] min-w-fit flex-1 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors"
              style={{
                color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {isSelected && (
                <motion.span
                  layoutId="library-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white/12"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Built-in 83-track Playlist + Room-added tracks */}
      {activeTab === 'playlist' && (
        <div className="space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" strokeWidth={1.6} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search songs or artists"
              aria-label="Search playlist tracks"
              className="min-h-[46px] w-full rounded-full border border-white/10 bg-[#111114] py-3 pl-11 pr-4 text-base text-white placeholder:text-white/38 focus:border-white/25"
            />
          </div>

          <StaggerList className="snap-y snap-proximity divide-y divide-white/8">
            {filteredPlaylist.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                <div className="surface-flat flex h-12 w-12 items-center justify-center rounded-full text-white/50">
                  <Music className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                </div>
                <p className="text-[15px] text-white/62">
                  No songs match “{searchQuery}”.
                </p>
              </div>
            ) : (
              visiblePlaylist.map((track, idx) => {
                const isCurrent =
                  currentTrackId === track.id ||
                  (track.trackKey && currentTrackId === track.trackKey);
                const liked = isLikedByMe(track);
                const isAdded = Boolean(track.isAdded);

                return (
                  <StaggerItem
                    key={track.trackKey || track.id}
                    index={idx}
                    className={`snap-start flex min-h-[68px] w-full items-center justify-between gap-2 py-3 transition-colors ${
                      isCurrent ? 'rounded-[12px] bg-white/[0.04] px-3' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleChooseTrack(track)}
                      className="glass-press flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                    >
                      <span className="w-6 shrink-0 text-right text-[13px] tabular-nums text-white/38">
                        {idx + 1}
                      </span>
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[12px] border border-white/10">
                        <ArtworkIllustration
                          albumArtUrl={track.albumArtUrl}
                          title={track.title}
                          artist={track.artist}
                          className="h-full w-full"
                        />
                        {isCurrent && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                            <Volume2
                              className="h-4 w-4"
                              strokeWidth={1.6}
                              style={{ color: 'var(--accent)' }}
                            />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="truncate text-[15px] font-medium leading-snug"
                            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            {track.title}
                          </span>
                          {isAdded && (
                            <span className="shrink-0 rounded-full border border-white/10 bg-white/6 px-2 py-0.5 text-[13px] text-white/62">
                              Added
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[13px] text-white/62">
                          {track.artist}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleLike(track)}
                        aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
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

                      {isAdded && track.trackKey ? (
                        <button
                          type="button"
                          onClick={() => onRemoveAddedTrack(track.trackKey!)}
                          aria-label={`Remove ${track.title} from room playlist`}
                          className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/46 hover:bg-white/6 hover:text-rose-300"
                        >
                          <X className="h-4 w-4" strokeWidth={1.6} />
                        </button>
                      ) : (
                        <span className="pr-1 text-[13px] tabular-nums text-white/38">
                          {isCurrent ? 'Playing' : formatDuration(track.durationMs)}
                        </span>
                      )}
                    </div>
                  </StaggerItem>
                );
              })
            )}
          </StaggerList>

          {visibleCount < filteredPlaylist.length && (
            <div ref={sentinelRef} className="py-3 text-center">
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) => Math.min(filteredPlaylist.length, prev + 40))
                }
                className="cursor-pointer text-[13px] text-white/62 hover:text-white"
              >
                Show more ({filteredPlaylist.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Voice Notes */}
      {activeTab === 'voice' && (
        <VoiceNotesTab
          roomId={roomId}
          myIdentity={myIdentity}
          listenerNames={listenerNames}
          currentTrackId={currentTrackId}
          voiceNotes={voiceNotes}
          storageUsedBytes={voiceStorageUsedBytes}
          storageLimitBytes={voiceStorageLimitBytes}
          loading={loadingVoiceNotes}
          isLikedByMe={isLikedByMe}
          onPlayTrack={handleChooseTrack}
          onToggleLike={onToggleLike}
          onDeleteVoiceNote={onDeleteVoiceNote}
          onRefreshVoiceNotes={onRefreshVoiceNotes}
        />
      )}

      {/* Tab 3: Search Online + Collapsible "Paste a link" */}
      {activeTab === 'search' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runRemoteSearch(remoteQuery);
            }}
            className="flex items-center gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" strokeWidth={1.6} />
              <input
                type="text"
                value={remoteQuery}
                onChange={(e) => setRemoteQuery(e.target.value)}
                placeholder="Search any song or artist…"
                aria-label="Search online music"
                className="min-h-[46px] w-full rounded-full border border-white/10 bg-[#111114] py-3 pl-11 pr-4 text-base text-white placeholder:text-white/38 focus:border-white/25"
              />
            </div>
            <button
              type="submit"
              disabled={remoteLoading || !remoteQuery.trim()}
              className="glass-press min-h-[46px] cursor-pointer rounded-full bg-white px-5 py-3 text-[13px] font-medium text-[#09090B] hover:bg-white/92 disabled:opacity-45"
            >
              {remoteLoading ? 'Searching…' : 'Search'}
            </button>
          </form>

          {remoteError && (
            <div
              role="alert"
              className="surface-flat rounded-[12px] px-4 py-3 text-[13px] text-amber-200"
            >
              {remoteError}
            </div>
          )}

          {remoteLoading ? (
            <div className="space-y-3" aria-busy="true">
              <p className="text-[13px] text-white/50">Searching catalog for matching tracks…</p>
              <SkeletonList rows={4} />
            </div>
          ) : remoteResults.length > 0 ? (
            <StaggerList className="snap-y snap-proximity divide-y divide-white/8">
              {remoteResults.map((item, idx) => {
                const isAdded = addedTrackKeySet.has(item.trackKey);
                const isAdding = addingTrackKey === item.trackKey;
                return (
                  <StaggerItem
                    key={item.trackKey}
                    index={idx}
                    className="snap-start flex min-h-[68px] items-center justify-between gap-2 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => handlePlayRemoteTrack(item)}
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
                        <div className="truncate text-[15px] font-medium text-white">
                          {item.title}
                        </div>
                        <div className="mt-0.5 truncate text-[13px] text-white/62">
                          {item.artist} · {formatDuration(item.durationMs)}
                        </div>
                      </div>
                    </button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.88 }}
                      disabled={isAdded || isAdding}
                      onClick={() => handleAddRemoteTrack(item)}
                      aria-label={isAdded ? `${item.title} added to playlist` : `Add ${item.title} to playlist`}
                      className="surface-subtle flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full disabled:opacity-75"
                      style={{ color: isAdded ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {isAdded ? (
                        <Check className="h-4 w-4" strokeWidth={1.8} />
                      ) : (
                        <Plus className="h-4 w-4" strokeWidth={1.6} />
                      )}
                    </motion.button>
                  </StaggerItem>
                );
              })}
            </StaggerList>
          ) : hasSearchedRemote && !remoteError ? (
            <div className="py-10 text-center text-[15px] text-white/62">
              No songs found for “{remoteQuery}”.
            </div>
          ) : (
            <div className="py-6 text-center text-[13px] text-white/50">
              Search songs to play immediately or add to your shared room playlist.
            </div>
          )}

          {/* Collapsible "Paste a link" HTTPS direct stream */}
          <div className="surface-flat overflow-hidden rounded-[20px]">
            <button
              type="button"
              onClick={() => setShowPasteLink((prev) => !prev)}
              className="flex min-h-[52px] w-full cursor-pointer items-center justify-between px-4 py-3.5 text-[15px] font-medium text-white"
            >
              <span className="flex items-center gap-2.5">
                <LinkIcon className="h-4 w-4 text-white/55" strokeWidth={1.6} />
                <span>Paste a link (direct HTTPS audio)</span>
              </span>
              {showPasteLink ? (
                <ChevronUp className="h-4 w-4 text-white/50" strokeWidth={1.6} />
              ) : (
                <ChevronDown className="h-4 w-4 text-white/50" strokeWidth={1.6} />
              )}
            </button>

            <AnimatePresence initial={false}>
              {showPasteLink && (
                <motion.form
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  onSubmit={handleAddOrPlayDirectLink}
                  className="overflow-hidden border-t border-white/8"
                >
                  <div className="space-y-4 px-4 pb-5 pt-4">
                    <p className="text-[13px] leading-relaxed text-white/62">
                      Paste a direct HTTPS MP3, M4A, or AAC audio link. Private and local addresses are blocked automatically.
                    </p>

                    {customError && (
                      <p role="alert" className="text-[13px] text-rose-300">
                        {customError}
                      </p>
                    )}

                    <input
                      type="url"
                      value={customUrl}
                      onChange={(e) => {
                        setCustomUrl(e.target.value);
                        setCustomError(null);
                      }}
                      placeholder="https://example.com/song.mp3"
                      className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-base text-white placeholder:text-white/38"
                    />

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="Title (optional)"
                        className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-base text-white placeholder:text-white/38"
                      />
                      <input
                        type="text"
                        value={customArtist}
                        onChange={(e) => setCustomArtist(e.target.value)}
                        placeholder="Artist (optional)"
                        className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-base text-white placeholder:text-white/38"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={customBusy}
                      className="glass-press flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-medium text-[#09090B] disabled:opacity-45"
                    >
                      <Play className="h-4 w-4 fill-current" strokeWidth={1.6} />
                      <span>{customBusy ? 'Verifying link…' : 'Add & play on both phones'}</span>
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Tab 4: Spotify Dual Connect */}
      {spotifyEnabled && activeTab === 'spotify' && (
        <div className="grid grid-cols-1 gap-4 py-1 md:grid-cols-2">
          <div className="surface-flat space-y-3 rounded-[20px] p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-medium text-white">Spotify Dual Connect</h3>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/6 px-2.5 py-1 text-[13px] text-white/80">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                Plays when locked
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-white/62">
              Link your Spotify Premium accounts using secure PKCE sign-in to keep native playback synced even with the screen locked.
            </p>
            <button
              type="button"
              onClick={() => {
                if (variant === 'sheet') onClose();
                onOpenSpotifyConnect();
              }}
              className="glass-press mt-2 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-medium text-[#09090B]"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={1.6} />
              <span>Open Spotify Connect</span>
            </button>
          </div>

          <div className="surface-flat flex flex-col justify-center space-y-2.5 rounded-[20px] p-5">
            <h3 className="text-[17px] font-medium text-white">Built-in playlist</h3>
            <p className="text-[13px] leading-relaxed text-white/62">
              All {ROMANTIC_55_PLAYLIST.length} curated tracks in the playlist tab stream directly without needing any third-party account login.
            </p>
          </div>
        </div>
      )}

      <LikedSongsSheet
        isOpen={showLikedSheet}
        onClose={() => setShowLikedSheet(false)}
        myIdentity={myIdentity}
        listenerNames={listenerNames}
        currentTrackId={currentTrackId}
        likesState={likesState}
        onPlayTrack={handleChooseTrack}
        onToggleLike={onToggleLike}
      />
    </div>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage
        title="Library"
        subtitle="Plays in sync on both devices"
        headerActions={headerActions}
      >
        {content}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Library"
      subtitle="Plays in sync on both devices"
      variant={variant}
    >
      <div className="mb-3 flex justify-end">{headerActions}</div>
      {content}
    </LiquidGlassSheet>
  );
};
