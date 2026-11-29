/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { TrackMetadata } from '../lib/session-state.js';
import { CURATED_MUSIC_LIBRARY } from '../lib/music-library.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { Music, Play, Search, ExternalLink, Volume2 } from 'lucide-react';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { ArtworkIllustration } from './ArtworkIllustration.js';

interface MusicBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTrackId: string;
  isController: boolean;
  onSelectTrack: (track: TrackMetadata) => void;
  onOpenSpotifyConnect: () => void;
  variant?: 'page' | 'sheet' | 'panel';
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const MusicBrowserModal: React.FC<MusicBrowserModalProps> = ({
  isOpen,
  onClose,
  currentTrackId,
  onSelectTrack,
  onOpenSpotifyConnect,
  variant = 'page',
}) => {
  const [activeTab, setActiveTab] = useState<'romantic55' | 'curated' | 'custom' | 'jiosaavn'>('romantic55');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFiltering, setIsFiltering] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customGenre, setCustomGenre] = useState('Lo-Fi Stream');
  const [customError, setCustomError] = useState<string | null>(null);

  // Brief subtle skeleton feedback when switching tabs
  useEffect(() => {
    if (!isOpen) return;
    setIsFiltering(true);
    const t = window.setTimeout(() => setIsFiltering(false), 140);
    return () => window.clearTimeout(t);
  }, [activeTab, isOpen]);

  const filtered55Tracks = ROMANTIC_55_PLAYLIST.filter((track) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q);
  });

  const filteredCuratedTracks = CURATED_MUSIC_LIBRARY.filter((track) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      track.genre.toLowerCase().includes(q)
    );
  });

  const handlePlayCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) {
      setCustomError('Enter an audio stream URL to play.');
      return;
    }

    try {
      new URL(customUrl.trim());
    } catch {
      setCustomError('Enter a valid URL starting with http:// or https://');
      return;
    }

    const newTrack: TrackMetadata = {
      id: `custom-${Date.now()}`,
      title: customTitle.trim() || 'Custom Stream',
      artist: customArtist.trim() || 'Direct Audio',
      durationMs: 180000,
      albumArtUrl: '',
      sourceType: 'stream',
      audioUrl: customUrl.trim(),
      genre: customGenre,
    };

    onSelectTrack(newTrack);
    if (variant === 'sheet') onClose();
  };

  const tabs: { id: 'romantic55' | 'curated' | 'custom' | 'jiosaavn'; label: string }[] = [
    { id: 'romantic55', label: `Playlist (${ROMANTIC_55_PLAYLIST.length})` },
    { id: 'curated', label: 'Chill' },
    { id: 'custom', label: 'Stream URL' },
    { id: 'jiosaavn', label: 'Spotify' },
  ];

  const handleChooseTrack = (track: TrackMetadata) => {
    onSelectTrack(track);
    if (variant === 'sheet') onClose();
  };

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
              className="glass-press flex-1 min-w-fit px-3.5 py-2 min-h-[38px] rounded-full text-[12px] font-medium whitespace-nowrap transition-all cursor-pointer"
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

      {/* Tab 1 & 2: Playlist & Curated */}
      {(activeTab === 'romantic55' || activeTab === 'curated') && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 stroke-[1.75] text-white/42 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeTab === 'romantic55' ? 'Search songs or artists' : 'Search chill tracks'}
              aria-label="Search tracks"
              className="liquid-glass-inner w-full pl-11 pr-4 py-3 min-h-[44px] rounded-full text-[13px] text-white/94 placeholder:text-white/40 transition-colors"
            />
          </div>

          {isFiltering ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="flex items-center gap-3.5 p-2.5">
                  <div className="w-11 h-11 rounded-[12px] skeleton-bar shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 skeleton-bar" />
                    <div className="h-3 w-1/3 skeleton-bar" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(activeTab === 'romantic55' ? filtered55Tracks : filteredCuratedTracks).length === 0 ? (
                <div className="md:col-span-2 py-14 flex flex-col items-center justify-center text-center gap-3">
                  <div className="liquid-glass-inner w-11 h-11 rounded-full flex items-center justify-center text-white/48">
                    <Music className="w-5 h-5 stroke-[1.5]" aria-hidden="true" />
                  </div>
                  <p className="text-[13px] font-medium text-white/62">
                    No songs match “{searchQuery}”.
                  </p>
                </div>
              ) : (
                (activeTab === 'romantic55' ? filtered55Tracks : filteredCuratedTracks).map((track, idx) => {
                  const isCurrent = currentTrackId === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => handleChooseTrack(track)}
                      className={`glass-press w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[60px] rounded-[20px] text-left transition-all cursor-pointer ${
                        isCurrent ? 'liquid-glass-inner' : 'hover:bg-white/[0.045]'
                      }`}
                      style={{
                        background: isCurrent
                          ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12)) 0%, color-mix(in srgb, var(--accent-soft) 32%, rgba(255,255,255,0.04)) 100%)'
                          : undefined,
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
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
                              <Volume2 className="w-4 h-4 stroke-[1.75]" style={{ color: 'var(--accent)' }} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div
                            className="text-[14px] font-medium truncate leading-snug"
                            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            {track.title}
                          </div>
                          <div className="text-[12px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                            {track.artist}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 text-[11px] tabular-nums text-white/48 pr-1">
                        {isCurrent ? 'Playing' : formatDuration(track.durationMs)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Custom Stream Input */}
      {activeTab === 'custom' && (
        <form onSubmit={handlePlayCustomUrl} className="max-w-[520px] space-y-5">
          <p className="text-[13px] text-white/64 leading-relaxed">
            Paste a direct MP3 or AAC audio link to listen together across both phones.
          </p>

          {customError && (
            <p role="alert" className="text-[12px] text-rose-300/90">
              {customError}
            </p>
          )}

          <div className="space-y-3.5">
            <div>
              <label className="type-micro block mb-1.5">Stream URL</label>
              <input
                type="url"
                value={customUrl}
                onChange={(e) => {
                  setCustomUrl(e.target.value);
                  setCustomError(null);
                }}
                placeholder="https://example.com/song.mp3"
                className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] text-[13px] text-white/94 placeholder:text-white/40 transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="type-micro block mb-1.5">Title</label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Song title"
                  className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] text-[13px] text-white/94 placeholder:text-white/40 transition-colors"
                />
              </div>
              <div>
                <label className="type-micro block mb-1.5">Artist</label>
                <input
                  type="text"
                  value={customArtist}
                  onChange={(e) => setCustomArtist(e.target.value)}
                  placeholder="Artist"
                  className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] text-[13px] text-white/94 placeholder:text-white/40 transition-colors"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="glass-press w-full py-3.5 px-5 min-h-[48px] rounded-full text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background:
                'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
              color: 'var(--accent-ink)',
              boxShadow: '0 8px 24px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
            }}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play on both phones</span>
          </button>
        </form>
      )}

      {/* Tab 4: Spotify Dual Connect */}
      {activeTab === 'jiosaavn' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-1">
          <div className="liquid-glass-inner p-5 rounded-[24px] space-y-3">
            <h3 className="text-[15px] font-medium text-white/94">Spotify Dual Connect</h3>
            <p className="text-[13px] text-white/64 leading-relaxed">
              Link your Spotify Premium accounts to play full catalog tracks in sync on both devices.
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
              All 55 tracks in the playlist tab stream directly without needing any third-party account login.
            </p>
          </div>
        </div>
      )}
    </div>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage title="Library" subtitle="Plays in sync on both devices">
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
      {content}
    </LiquidGlassSheet>
  );
};
