/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { TrackMetadata } from '../lib/session-state.js';
import { CURATED_MUSIC_LIBRARY, CuratedTrack } from '../lib/music-library.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import {
  Music,
  Play,
  Search,
  Radio,
  Sparkles,
  X,
  ExternalLink,
  Check,
  Disc3,
  Heart,
  Volume2,
  AlertTriangle,
} from 'lucide-react';

interface MusicBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTrackId: string;
  isController: boolean;
  onSelectTrack: (track: TrackMetadata) => void;
  onOpenSpotifyConnect: () => void;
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
  isController,
  onSelectTrack,
  onOpenSpotifyConnect,
}) => {
  const [activeTab, setActiveTab] = useState<'romantic55' | 'curated' | 'custom' | 'jiosaavn'>('romantic55');
  const [searchQuery, setSearchQuery] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customGenre, setCustomGenre] = useState('Lo-Fi Stream');
  const [customError, setCustomError] = useState<string | null>(null);

  if (!isOpen) return null;

  const filtered55Tracks = ROMANTIC_55_PLAYLIST.filter((track) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q)
    );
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
      setCustomError('Please enter an audio or stream URL');
      return;
    }

    try {
      new URL(customUrl.trim());
    } catch {
      setCustomError('Please enter a valid URL starting with http:// or https://');
      return;
    }

    const newTrack: TrackMetadata = {
      id: `custom-${Date.now()}`,
      title: customTitle.trim() || 'Custom Streamed Audio',
      artist: customArtist.trim() || 'User Stream',
      durationMs: 180000,
      albumArtUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80',
      sourceType: 'stream',
      audioUrl: customUrl.trim(),
      genre: customGenre,
    };

    onSelectTrack(newTrack);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-neutral-950/90 backdrop-blur-md">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-4 sm:p-6 shadow-2xl space-y-3.5 text-neutral-100 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-2.5 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
              <Disc3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Music &amp; Track Selector</h2>
              <p className="text-[11px] text-neutral-400">
                Choose any song — plays synchronously on both phones
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 p-1 bg-neutral-950 rounded-xl border border-neutral-800 text-xs font-semibold overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('romantic55')}
            className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === 'romantic55'
                ? 'bg-emerald-500 text-neutral-950 font-bold shadow-sm'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Heart className="w-3.5 h-3.5 fill-current" />
            <span>55 Songs List</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('curated')}
            className={`flex-1 min-w-[90px] py-2 px-2.5 rounded-lg transition ${
              activeTab === 'curated'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Lo-Fi Chill
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('custom')}
            className={`flex-1 min-w-[95px] py-2 px-2.5 rounded-lg transition ${
              activeTab === 'custom'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Custom Stream
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('jiosaavn')}
            className={`flex-1 min-w-[100px] py-2 px-2.5 rounded-lg transition ${
              activeTab === 'jiosaavn'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Spotify / Info
          </button>
        </div>

        {/* Tab 1: The User's 55 Romantic Songs List */}
        {activeTab === 'romantic55' && (
          <div className="space-y-3 flex-1 flex flex-col min-h-0">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all 55 songs or singers..."
                className="w-full pl-9 pr-3.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Subtitle helper */}
            <div className="flex items-center justify-between text-[11px] text-neutral-400 px-1">
              <span>Showing {filtered55Tracks.length} of 55 songs</span>
              <span className="text-emerald-400 font-medium">Tap any song to play on both phones</span>
            </div>

            {/* Song List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[300px]">
              {filtered55Tracks.map((track, idx) => {
                const isCurrent = currentTrackId === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      onSelectTrack(track);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between p-2.5 rounded-2xl border text-left transition ${
                      isCurrent
                        ? 'bg-emerald-950/40 border-emerald-500/80 shadow-md shadow-emerald-500/10'
                        : 'bg-neutral-950/60 border-neutral-800/80 hover:border-neutral-700 hover:bg-neutral-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Track Number */}
                      <span className="text-[11px] font-mono font-bold text-neutral-500 w-5 text-right shrink-0">
                        {idx + 1}
                      </span>

                      {/* Album Art */}
                      <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-neutral-800 shrink-0 border border-neutral-800">
                        <img
                          src={track.albumArtUrl}
                          alt={track.title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        {isCurrent && (
                          <div className="absolute inset-0 bg-emerald-950/70 flex items-center justify-center">
                            <Volume2 className="w-5 h-5 text-emerald-400 animate-pulse" />
                          </div>
                        )}
                      </div>

                      {/* Title & Artist */}
                      <div className="min-w-0 pr-2">
                        <h3 className={`text-xs font-bold truncate ${isCurrent ? 'text-emerald-300' : 'text-white'}`}>
                          {track.title}
                        </h3>
                        <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    {/* Play / Playing Badge */}
                    <div className="shrink-0 pl-2">
                      {isCurrent ? (
                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-1 rounded-lg border border-emerald-800 flex items-center gap-1">
                          <Check className="w-3 h-3" /> Playing
                        </span>
                      ) : (
                        <span className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-emerald-500 hover:text-neutral-950 hover:border-emerald-500 text-neutral-300 transition flex items-center justify-center">
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Curated Lo-Fi Library */}
        {activeTab === 'curated' && (
          <div className="space-y-3 flex-1 flex flex-col min-h-0">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chill / calibration tracks..."
                className="w-full pl-9 pr-3.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[300px]">
              {filteredCuratedTracks.map((track) => {
                const isCurrent = currentTrackId === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      onSelectTrack(track);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition ${
                      isCurrent
                        ? 'bg-emerald-950/40 border-emerald-500/80 shadow-md'
                        : 'bg-neutral-950/60 border-neutral-800/80 hover:border-neutral-700 hover:bg-neutral-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-neutral-800 shrink-0">
                        {track.albumArtUrl ? (
                          <img src={track.albumArtUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-neutral-800 text-emerald-400">
                            <Radio className="w-6 h-6" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold text-white truncate">{track.title}</h3>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 font-medium shrink-0">
                            {track.genre}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-400 truncate">{track.artist}</p>
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300">
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: Custom Stream Input */}
        {activeTab === 'custom' && (
          <form onSubmit={handlePlayCustomUrl} className="space-y-3.5 flex-1 overflow-y-auto">
            <div className="p-3.5 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Radio className="w-4 h-4 text-emerald-400" />
                <span>Stream Any Web Audio (MP3 / AAC)</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Paste any direct audio link, podcast episode, or live stream to broadcast to both phones simultaneously.
              </p>
            </div>

            {customError && (
              <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-xl text-xs text-rose-300">
                {customError}
              </div>
            )}

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                  Audio Stream URL *
                </label>
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => {
                    setCustomUrl(e.target.value);
                    setCustomError(null);
                  }}
                  placeholder="https://example.com/song.mp3"
                  className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                    Song Title
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. Our Song"
                    className="w-full px-3.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                    Artist Name
                  </label>
                  <input
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder="e.g. Favorite Singer"
                    className="w-full px-3.5 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Broadcast Custom Audio to Both Devices</span>
            </button>
          </form>
        )}

        {/* Tab 4: Spotify & JioSaavn Info */}
        {activeTab === 'jiosaavn' && (
          <div className="space-y-3 flex-1 overflow-y-auto text-xs text-neutral-300">
            <div className="p-3.5 bg-emerald-950/40 rounded-2xl border border-emerald-800/60 space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-300 font-bold">
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Spotify In-Web Dual Connect</span>
              </div>
              <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                Connect your Spotify Premium accounts to sync full-length Spotify catalog playback on both phones.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSpotifyConnect();
                }}
                className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open Spotify In-Web Controller</span>
              </button>
            </div>

            <div className="p-3.5 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-2">
              <div className="flex items-center gap-2 text-white font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Why 55 In-App Songs are Provided</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Because JioSaavn has no public OAuth developer API, SyncTwo has downloaded and built-in the 55 romantic tracks directly into the app so you and your partner can just select and play immediately without needing any login!
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
