/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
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
      className="liquid-glass-inner glass-press min-h-[40px] px-3.5 py-2 rounded-full flex items-center gap-1.5 text-[12px] font-medium text-white/90 whitespace-nowrap cursor-pointer"
    >
      <Heart
        className="w-3.5 h-3.5 stroke-[1.75]"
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
    <div className="space-y-5">
      {/* Apple Liquid Glass Segmented Capsule */}
      <div className="liquid-glass-inner flex items-center gap-1 p-1 rounded-full overflow-x-auto thin-scroll">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="glass-press flex-1 min-w-fit px-3.5 py-2 min-h-[40px] rounded-full text-[12px] font-medium whitespace-nowrap transition-all cursor-pointer"
              style={{
                background: isSelected
                  ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, color-mix(in srgb, var(--accent-soft) 65%, rgba(255,255,255,0.08)) 100%)'
                  : 'transparent',
                boxShadow: isSelected
                  ? '0 4px 12px -4px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.45)'
                  : 'none',
                color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Built-in 83-track Playlist (exact existing look) + Room-added tracks */}
      {activeTab === 'playlist' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 stroke-[1.75] text-white/42 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search songs or artists"
              aria-label="Search playlist tracks"
              className="liquid-glass-inner w-full pl-11 pr-4 py-3 min-h-[44px] rounded-full text-[13px] text-white/94 placeholder:text-white/40 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {filteredPlaylist.length === 0 ? (
              <div className="md:col-span-2 py-14 flex flex-col items-center justify-center text-center gap-3">
                <div className="liquid-glass-inner w-11 h-11 rounded-full flex items-center justify-center text-white/48">
                  <Music className="w-5 h-5 stroke-[1.5]" aria-hidden="true" />
                </div>
                <p className="text-[13px] font-medium text-white/62">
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
                  <div
                    key={track.trackKey || track.id}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[60px] rounded-[20px] transition-all ${
                      isCurrent ? 'liquid-glass-inner' : 'hover:bg-white/[0.045]'
                    }`}
                    style={{
                      background: isCurrent
                        ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12)) 0%, color-mix(in srgb, var(--accent-soft) 32%, rgba(255,255,255,0.04)) 100%)'
                        : undefined,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleChooseTrack(track)}
                      className="glass-press flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="text-[11px] tabular-nums text-white/38 w-5 text-right shrink-0">
                        {idx + 1}
                      </span>
                      <div className="relative w-11 h-11 rounded-[12px] overflow-hidden shrink-0 ring-1 ring-white/15">
                        <ArtworkIllustration
                          albumArtUrl={track.albumArtUrl}
                          title={track.title}
                          artist={track.artist}
                          className="w-full h-full"
                        />
                        {isCurrent && (
                          <div className="absolute inset-0 bg-black/52 flex items-center justify-center">
                            <Volume2
                              className="w-4 h-4 stroke-[1.75]"
                              style={{ color: 'var(--accent)' }}
                            />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-[14px] font-medium truncate leading-snug"
                            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            {track.title}
                          </span>
                          {isAdded && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/[0.09] text-white/64 shrink-0">
                              Added
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[12px] truncate mt-0.5"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {track.artist}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleLike(track)}
                        aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
                        className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                      >
                        <Heart
                          className="w-3.5 h-3.5 stroke-[1.75]"
                          style={{
                            color: liked ? 'var(--accent)' : 'var(--text-tertiary)',
                            fill: liked ? 'var(--accent)' : 'transparent',
                          }}
                        />
                      </button>

                      {isAdded && track.trackKey ? (
                        <button
                          type="button"
                          onClick={() => onRemoveAddedTrack(track.trackKey!)}
                          aria-label={`Remove ${track.title} from room playlist`}
                          className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full hover:bg-white/[0.08] text-white/46 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 stroke-[1.75]" />
                        </button>
                      ) : (
                        <span className="text-[11px] tabular-nums text-white/48 pr-1">
                          {isCurrent ? 'Playing' : formatDuration(track.durationMs)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {visibleCount < filteredPlaylist.length && (
            <div ref={sentinelRef} className="py-3 text-center">
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) => Math.min(filteredPlaylist.length, prev + 40))
                }
                className="text-[12px] text-white/55 hover:text-white/85 cursor-pointer"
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
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runRemoteSearch(remoteQuery);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 stroke-[1.75] text-white/42 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={remoteQuery}
                onChange={(e) => setRemoteQuery(e.target.value)}
                placeholder="Search any song or artist…"
                aria-label="Search online music"
                className="liquid-glass-inner w-full pl-11 pr-4 py-3 min-h-[44px] rounded-full text-[13px] text-white/94 placeholder:text-white/40"
              />
            </div>
            <button
              type="submit"
              disabled={remoteLoading || !remoteQuery.trim()}
              className="glass-press px-5 py-3 min-h-[44px] rounded-full text-[12px] font-medium cursor-pointer disabled:opacity-50"
              style={{
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                color: 'var(--accent-ink)',
              }}
            >
              {remoteLoading ? 'Searching…' : 'Search'}
            </button>
          </form>

          {remoteError && (
            <div
              role="alert"
              className="liquid-glass-inner px-4 py-3 rounded-[18px] text-[12px] text-amber-200/90"
            >
              {remoteError}
            </div>
          )}

          {remoteLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 p-2.5">
                  <div className="w-11 h-11 rounded-[12px] skeleton-bar shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 skeleton-bar" />
                    <div className="h-3 w-1/3 skeleton-bar" />
                  </div>
                </div>
              ))}
            </div>
          ) : remoteResults.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {remoteResults.map((item) => {
                const isAdded = addedTrackKeySet.has(item.trackKey);
                const isAdding = addingTrackKey === item.trackKey;
                return (
                  <div
                    key={item.trackKey}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[60px] rounded-[20px] hover:bg-white/[0.045]"
                  >
                    <button
                      type="button"
                      onClick={() => handlePlayRemoteTrack(item)}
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
                        <div className="text-[14px] font-medium text-white/94 truncate">
                          {item.title}
                        </div>
                        <div className="text-[12px] text-white/56 truncate mt-0.5">
                          {item.artist} · {formatDuration(item.durationMs)}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isAdded || isAdding}
                      onClick={() => handleAddRemoteTrack(item)}
                      aria-label={isAdded ? `${item.title} added to playlist` : `Add ${item.title} to playlist`}
                      className="liquid-glass-inner glass-press w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-75"
                      style={{ color: isAdded ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {isAdded ? (
                        <Check className="w-4 h-4 stroke-[2]" />
                      ) : (
                        <Plus className="w-4 h-4 stroke-[1.75]" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : hasSearchedRemote && !remoteError ? (
            <div className="py-10 text-center text-[13px] text-white/58">
              No songs found for “{remoteQuery}”.
            </div>
          ) : (
            <div className="py-6 text-center text-[13px] text-white/52">
              Search songs to play immediately or add to your shared room playlist.
            </div>
          )}

          {/* Collapsible "Paste a link" HTTPS direct stream */}
          <div className="liquid-glass-inner rounded-[22px] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPasteLink((prev) => !prev)}
              className="w-full px-4 py-3.5 min-h-[48px] flex items-center justify-between text-[13px] font-medium text-white/86 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <LinkIcon className="w-4 h-4 text-white/55" />
                <span>Paste a link (direct HTTPS audio)</span>
              </span>
              {showPasteLink ? (
                <ChevronUp className="w-4 h-4 text-white/50" />
              ) : (
                <ChevronDown className="w-4 h-4 text-white/50" />
              )}
            </button>

            {showPasteLink && (
              <form
                onSubmit={handleAddOrPlayDirectLink}
                className="px-4 pb-4 pt-1 space-y-3.5 border-t border-white/[0.06]"
              >
                <p className="text-[12px] text-white/56 leading-relaxed">
                  Paste a direct HTTPS MP3, M4A, or AAC audio link. Private/local addresses are blocked automatically.
                </p>

                {customError && (
                  <p role="alert" className="text-[12px] text-rose-300">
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
                  className="liquid-glass-inner w-full px-4 py-2.5 min-h-[44px] rounded-[16px] text-[13px] text-white/94 placeholder:text-white/38"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Title (optional)"
                    className="liquid-glass-inner w-full px-4 py-2.5 min-h-[44px] rounded-[16px] text-[13px] text-white/94 placeholder:text-white/38"
                  />
                  <input
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder="Artist (optional)"
                    className="liquid-glass-inner w-full px-4 py-2.5 min-h-[44px] rounded-[16px] text-[13px] text-white/94 placeholder:text-white/38"
                  />
                </div>

                <button
                  type="submit"
                  disabled={customBusy}
                  className="glass-press w-full py-3 px-5 min-h-[44px] rounded-full text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  style={{
                    background:
                      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{customBusy ? 'Verifying link…' : 'Add & play on both phones'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Spotify Dual Connect (hidden when spotifyEnabled === false) */}
      {spotifyEnabled && activeTab === 'spotify' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-1">
          <div className="liquid-glass-inner p-5 rounded-[24px] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-medium text-white/94">Spotify Dual Connect</h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] text-[10px] font-medium text-white/80">
                <ShieldCheck className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                Plays even when locked
              </span>
            </div>
            <p className="text-[13px] text-white/64 leading-relaxed">
              Link your Spotify Premium accounts using secure PKCE sign-in to keep native playback synced even with the screen locked.
            </p>
            <button
              type="button"
              onClick={() => {
                if (variant === 'sheet') onClose();
                onOpenSpotifyConnect();
              }}
              className="glass-press mt-2 w-full py-3.5 px-5 min-h-[48px] rounded-full text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
              style={{
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
                color: 'var(--accent-ink)',
                boxShadow: '0 8px 24px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
              }}
            >
              <ExternalLink className="w-4 h-4 stroke-[1.75]" />
              <span>Open Spotify Connect</span>
            </button>
          </div>

          <div className="liquid-glass-inner p-5 rounded-[24px] space-y-2.5 flex flex-col justify-center">
            <h3 className="text-[14px] font-medium text-white/88">Built-in playlist</h3>
            <p className="text-[13px] text-white/54 leading-relaxed">
              All {ROMANTIC_55_PLAYLIST.length} curated tracks in the playlist tab stream directly without needing any third-party account login.
            </p>
          </div>
        </div>
      )}

      {/* Liked Songs Sheet */}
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
