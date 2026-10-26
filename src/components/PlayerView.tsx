/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
} from '../lib/session-state.js';
import { DriftEvaluation } from '../lib/sync-clock.js';
import { ConnectionState, PartnerStatus, SyncNotice } from '../hooks/useSyncConnection.js';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Volume1,
  ListMusic,
  SlidersHorizontal,
  Heart,
  Activity,
  ChevronDown,
  ChevronUp,
  Battery,
  BatteryCharging,
  Crown,
  Share2,
  Check,
  AlertCircle,
  Headphones,
} from 'lucide-react';

import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { DeviceBatteryInfo, isBatteryCritical } from '../lib/battery.js';
import { AppTheme, VisualizerStyle } from './CustomizationModal.js';

interface PlayerViewProps {
  myIdentity: UserIdentity;
  pairingSecret: string;
  connectionState: ConnectionState;
  sessionState: SessionState;
  partners: PartnerStatus;
  batteries: Record<UserIdentity, DeviceBatteryInfo | null>;
  partnerBattery: DeviceBatteryInfo | null;
  myBattery: DeviceBatteryInfo | null;
  currentPositionMs: number;
  driftInfo: DriftEvaluation;
  rtt: number;
  offset: number;
  delayTrimMs: number;
  volume: number;
  isAudioUnlocked: boolean;
  theme: AppTheme;
  visualizer: VisualizerStyle;
  showLyrics: boolean;
  notice: SyncNotice | null;
  onClearNotice: () => void;
  onSelectChoice: (choice: UserIdentity) => void;
  onMutation: (mutation: PlaybackMutation) => void;
  onDelayTrimChange: (val: number) => void;
  onVolumeChange: (val: number) => void;
  onUnlockAudio: () => void;
  onUpdateMyBattery: (battery: Partial<DeviceBatteryInfo>) => void;
  onOpenMusicBrowser: () => void;
  onOpenCustomization: () => void;
  onOpenSpotifyManager: () => void;
  onOpenSettings: () => void;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

function formatRemainingTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `-${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  myIdentity,
  pairingSecret,
  connectionState,
  sessionState,
  partners,
  batteries,
  partnerBattery,
  myBattery,
  currentPositionMs,
  driftInfo,
  rtt,
  offset,
  delayTrimMs,
  volume,
  isAudioUnlocked,
  notice,
  onClearNotice,
  onSelectChoice,
  onMutation,
  onDelayTrimChange,
  onVolumeChange,
  onUnlockAudio,
  onOpenMusicBrowser,
  onOpenCustomization,
  onOpenSettings,
}) => {
  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerIsConnected = Boolean(partners[partnerIdentity]);
  const isPartnerBatteryLow = partnerIsConnected && isBatteryCritical(partnerBattery);

  const [isFavorite, setIsFavorite] = useState<boolean>(true);
  const [showSyncDrawer, setShowSyncDrawer] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [showPartnerModal, setShowPartnerModal] = useState<boolean>(false);

  const track = sessionState.track;
  const isPlaying = sessionState.playing;
  const durationMs = track.durationMs || 240000;
  const progressRatio = Math.min(1, Math.max(0, currentPositionMs / durationMs));
  const remainingMs = Math.max(0, durationMs - currentPositionMs);

  const handlePlayPause = () => {
    if (!isAudioUnlocked) {
      onUnlockAudio();
    }
    if (isPlaying) {
      onMutation({ type: 'pause', positionMs: currentPositionMs });
    } else {
      onMutation({ type: 'play', positionMs: currentPositionMs });
    }
  };

  const handleSeekRelative = (deltaSeconds: number) => {
    const newPos = Math.max(0, Math.min(durationMs, currentPositionMs + deltaSeconds * 1000));
    onMutation({ type: 'seek', positionMs: newPos });
  };

  const handleScrubberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetMs = parseInt(e.target.value, 10);
    onMutation({ type: 'seek', positionMs: targetMs });
  };

  const handleCopyHerLink = () => {
    const currentOrigin = window.location.origin;
    const herUrl = `${currentOrigin}/?device=her&secret=${encodeURIComponent(pairingSecret)}`;
    navigator.clipboard.writeText(herUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  // Helper for battery rendering
  const renderBatteryDisplay = (identity: UserIdentity, fallbackLevel: number) => {
    const bat = batteries[identity] || (identity === myIdentity ? myBattery : partnerBattery);
    const level = bat ? bat.level : fallbackLevel;
    const isCharging = bat?.charging;

    return (
      <div className="flex items-center gap-1.5 text-xs text-neutral-300">
        {isCharging ? (
          <BatteryCharging className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        ) : (
          <Battery
            className={`w-3.5 h-3.5 shrink-0 ${
              level <= 20 ? 'text-rose-400' : level <= 40 ? 'text-amber-400' : 'text-neutral-300'
            }`}
          />
        )}
        <span className="font-medium text-[11px]">{level}%</span>
      </div>
    );
  };

  const isSakshamDJ = sessionState.controller === 'SAKSHAM';
  const isHerDJ = sessionState.controller === 'HER';

  return (
    <div
      onClick={!isAudioUnlocked ? onUnlockAudio : undefined}
      className="min-h-screen w-full bg-[#0a070f] text-neutral-100 flex flex-col justify-between items-center px-4 py-4 sm:py-6 max-w-[420px] mx-auto pb-safe pt-safe select-none relative overflow-hidden"
      style={{
        backgroundImage: `
          radial-gradient(circle at 50% 25%, rgba(68, 28, 56, 0.35) 0%, rgba(20, 11, 24, 0.9) 55%, #08060b 100%)
        `,
      }}
    >
      {/* Top Header */}
      <header className="w-full flex items-center justify-between z-10 pt-1">
        {/* Left Pill Capsule: Overlapping S & H + Listening together */}
        <button
          type="button"
          onClick={() => setShowPartnerModal(true)}
          className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-neutral-900/80 hover:bg-neutral-800/90 border border-neutral-800/80 backdrop-blur-xl transition active:scale-98 text-left shadow-lg"
          aria-label="View connection status and share link"
        >
          {/* Overlapping S & H Avatar Badges */}
          <div className="flex items-center">
            <div className="w-6 h-6 rounded-full bg-[#6b93f2] text-neutral-950 font-extrabold text-[11px] flex items-center justify-center -mr-1.5 z-10 shadow-sm border border-neutral-900">
              S
            </div>
            <div className="w-6 h-6 rounded-full bg-[#f87171] text-neutral-950 font-extrabold text-[11px] flex items-center justify-center z-0 shadow-sm border border-neutral-900">
              H
            </div>
          </div>

          <div className="flex flex-col leading-tight">
            <span className="text-white text-xs font-semibold tracking-tight">Listening together</span>
            <div className="flex items-center gap-1.5 text-[10px]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  partnerIsConnected ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : 'bg-neutral-500'
                }`}
              />
              <span className={partnerIsConnected ? 'text-neutral-300' : 'text-neutral-400'}>
                {partnerIsConnected ? 'Both active · in sync' : 'Partner offline'}
              </span>
            </div>
          </div>
        </button>

        {/* Right Action Icons: Library & Settings */}
        <div className="flex items-center gap-2">
          {/* Music Library Browser (55 Songs List) */}
          <button
            type="button"
            onClick={onOpenMusicBrowser}
            aria-label="Open 55 Songs library"
            className="w-10 h-10 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800/80 backdrop-blur-md text-neutral-200 hover:text-white flex items-center justify-center transition active:scale-95 shadow-md"
          >
            <ListMusic className="w-4 h-4" />
          </button>

          {/* Settings / Controls */}
          <button
            type="button"
            onClick={onOpenCustomization}
            aria-label="Settings and audio customization"
            className="w-10 h-10 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800/80 backdrop-blur-md text-neutral-200 hover:text-white flex items-center justify-center transition active:scale-95 shadow-md"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Global Server Notice Toast */}
      {notice && (
        <div
          role="alert"
          onClick={onClearNotice}
          className={`w-full my-2 p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition z-20 ${
            notice.level === 'warning'
              ? 'bg-amber-950/70 border-amber-800/60 text-amber-300'
              : notice.level === 'error'
              ? 'bg-rose-950/70 border-rose-800/60 text-rose-300'
              : 'bg-neutral-900/90 border-neutral-800 text-neutral-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{notice.message}</span>
          </div>
          <span className="text-[10px] uppercase font-bold text-neutral-400">Dismiss</span>
        </div>
      )}

      {/* Mobile Audio Autoplay Unlocking Helper (Smooth banner if audio locked) */}
      {!isAudioUnlocked && (
        <button
          type="button"
          onClick={onUnlockAudio}
          className="w-full my-2 py-2.5 px-4 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 transition animate-pulse z-20 shadow-lg shadow-emerald-500/10"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Tap anywhere to enable live audio on mobile</span>
        </button>
      )}

      {/* Main Player Area */}
      <main className="w-full flex flex-col items-center gap-4 my-auto py-2 z-10">
        {/* Large Artwork Card */}
        <div className="relative w-full aspect-square max-w-[340px] rounded-[32px] overflow-hidden bg-neutral-900 border border-neutral-800/80 shadow-2xl flex items-center justify-center group">
          {/* Main Artwork Image */}
          <img
            src={track.albumArtUrl || 'https://c.saavncdn.com/106/Once-Upon-A-Time-In-Mumbaai-Hindi-2010-20190629140417-500x500.jpg'}
            alt={track.title}
            className={`w-full h-full object-cover rounded-[32px] transition-transform duration-700 ${
              isPlaying ? 'scale-105' : 'scale-100'
            }`}
          />

          {/* Gentle ambient gradient inside card */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />

          {/* Bottom Badge inside artwork: ||| BOLLYWOOD ROMANCE */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-neutral-950/70 backdrop-blur-md border border-white/10 text-[10px] sm:text-[11px] font-bold tracking-widest text-neutral-100 uppercase flex items-center gap-2 shadow-lg">
            {/* Equalizer bars */}
            <div className="flex items-end gap-[2px] h-3">
              <span
                className={`w-[2.5px] bg-white rounded-full ${
                  isPlaying ? 'h-3 animate-[pulse_0.8s_ease-in-out_infinite]' : 'h-1.5'
                }`}
              />
              <span
                className={`w-[2.5px] bg-white rounded-full ${
                  isPlaying ? 'h-2 animate-[pulse_0.6s_ease-in-out_infinite_0.2s]' : 'h-2.5'
                }`}
              />
              <span
                className={`w-[2.5px] bg-white rounded-full ${
                  isPlaying ? 'h-3.5 animate-[pulse_0.9s_ease-in-out_infinite_0.4s]' : 'h-2'
                }`}
              />
            </div>
            <span>{track.genre ? track.genre.toUpperCase() : 'BOLLYWOOD ROMANCE'}</span>
          </div>
        </div>

        {/* Song Info Row: Title & Artist on Left, Heart Button on Right */}
        <div className="w-full flex items-center justify-between px-1">
          <div className="flex flex-col text-left pr-2 overflow-hidden">
            <h2 className="text-2xl sm:text-[26px] font-bold text-white tracking-tight truncate leading-tight">
              {track.title}
            </h2>
            <p className="text-sm font-medium text-neutral-400 truncate mt-0.5">
              {track.artist}
            </p>
          </div>

          {/* Favorite Heart Button */}
          <button
            type="button"
            onClick={() => setIsFavorite(!isFavorite)}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className="w-11 h-11 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800/80 flex items-center justify-center shrink-0 transition active:scale-90 shadow-md"
          >
            <Heart
              className={`w-5 h-5 transition ${
                isFavorite ? 'fill-[#f87171] text-[#f87171]' : 'text-neutral-400'
              }`}
            />
          </button>
        </div>

        {/* Timeline Progress Bar & Time */}
        <div className="w-full space-y-2 px-1">
          {/* Scrubber slider */}
          <div className="relative flex items-center w-full">
            <input
              type="range"
              min="0"
              max={durationMs}
              value={currentPositionMs}
              onChange={handleScrubberChange}
              aria-label="Playback track progress position"
              className="w-full h-1 bg-neutral-800 rounded-full appearance-none cursor-pointer accent-white"
            />
          </div>

          {/* Time display: Elapsed (3:00) on Left, Remaining (-2:08) on Right */}
          <div className="flex justify-between items-center text-xs font-mono text-neutral-400">
            <span>{formatTime(currentPositionMs)}</span>
            <span>{formatRemainingTime(remainingMs)}</span>
          </div>
        </div>

        {/* Transport Buttons: Seek -10s, Big White Play/Pause, Seek +10s */}
        <div className="flex items-center justify-center gap-7 py-1">
          {/* Seek -10s */}
          <button
            type="button"
            onClick={() => handleSeekRelative(-10)}
            aria-label="Seek back 10 seconds"
            className="w-12 h-12 flex items-center justify-center text-neutral-200 hover:text-white transition active:scale-90"
          >
            <div className="relative flex items-center justify-center">
              <RotateCcw className="w-7 h-7 stroke-[1.8]" />
              <span className="absolute text-[9px] font-bold mt-0.5">10</span>
            </div>
          </button>

          {/* Play / Pause Large White Button */}
          <button
            type="button"
            onClick={handlePlayPause}
            aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
            className="w-16 h-16 rounded-full bg-white hover:bg-neutral-100 text-black shadow-2xl flex items-center justify-center transition active:scale-95 shadow-white/10"
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 fill-black text-black stroke-[2.5]" />
            ) : (
              <Play className="w-6 h-6 fill-black text-black stroke-[2.5] translate-x-0.5" />
            )}
          </button>

          {/* Seek +10s */}
          <button
            type="button"
            onClick={() => handleSeekRelative(10)}
            aria-label="Seek forward 10 seconds"
            className="w-12 h-12 flex items-center justify-center text-neutral-200 hover:text-white transition active:scale-90"
          >
            <div className="relative flex items-center justify-center">
              <RotateCw className="w-7 h-7 stroke-[1.8]" />
              <span className="absolute text-[9px] font-bold mt-0.5">10</span>
            </div>
          </button>
        </div>

        {/* Volume Slider Row */}
        <div className="w-full flex items-center gap-3 px-2 pt-1">
          <button
            type="button"
            onClick={() => onVolumeChange(volume === 0 ? 0.8 : 0)}
            aria-label="Toggle mute"
            className="text-neutral-400 hover:text-neutral-200 transition"
          >
            {volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : volume < 0.5 ? (
              <Volume1 className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            aria-label="Local device volume slider"
            className="w-full h-1 bg-neutral-800 rounded-full appearance-none cursor-pointer accent-white"
          />
          <Volume2 className="w-4 h-4 text-neutral-400 shrink-0" />
        </div>
      </main>

      {/* Bottom Card: Saksham & Her Device Status + Drift Bar */}
      <footer className="w-full z-10 pt-2">
        <div className="p-3.5 rounded-[28px] bg-neutral-950/80 border border-neutral-800/80 w-full space-y-2.5 backdrop-blur-xl shadow-2xl">
          {/* Two Device Cards in Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* Saksham Card */}
            <button
              type="button"
              onClick={() => onSelectChoice('SAKSHAM')}
              className={`p-3 rounded-2xl flex flex-col justify-between h-[76px] text-left transition active:scale-98 ${
                isSakshamDJ
                  ? 'bg-[#1b2234] border border-[#3b5998]'
                  : 'bg-neutral-900/80 border border-neutral-800 hover:bg-neutral-900'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-sm font-semibold text-white">Saksham</span>
                {isSakshamDJ && (
                  <span className="px-2 py-0.5 rounded-full bg-[#6b93f2] text-neutral-950 font-bold text-[10px] flex items-center gap-1 shadow-sm">
                    <Crown className="w-3 h-3 fill-current" />
                    <span>DJ</span>
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between w-full text-neutral-400">
                <span className="text-xs">Android</span>
                {renderBatteryDisplay('SAKSHAM', 100)}
              </div>
            </button>

            {/* Her Card */}
            <button
              type="button"
              onClick={() => onSelectChoice('HER')}
              className={`p-3 rounded-2xl flex flex-col justify-between h-[76px] text-left transition active:scale-98 ${
                isHerDJ
                  ? 'bg-[#28171a] border border-[#5a272e]'
                  : 'bg-neutral-900/80 border border-neutral-800 hover:bg-neutral-900'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-sm font-semibold text-white">Her</span>
                {isHerDJ && (
                  <span className="px-2 py-0.5 rounded-full bg-[#f87171] text-neutral-950 font-bold text-[10px] flex items-center gap-1 shadow-sm">
                    <Crown className="w-3 h-3 fill-current" />
                    <span>DJ</span>
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between w-full text-neutral-400">
                <span className="text-xs">iPhone</span>
                {renderBatteryDisplay('HER', 20)}
              </div>
            </button>
          </div>

          {/* Sync & Earphone Trim Expander Button */}
          <button
            type="button"
            onClick={() => setShowSyncDrawer(!showSyncDrawer)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 text-xs text-neutral-300 transition active:scale-98"
          >
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-medium">Sync &amp; earphone trim</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="bg-emerald-950/90 border border-emerald-800/70 text-emerald-400 font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                {Math.abs(driftInfo.driftMs || 0).toFixed(1)} ms drift
              </span>
              {showSyncDrawer ? (
                <ChevronUp className="w-4 h-4 text-neutral-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-neutral-400" />
              )}
            </div>
          </button>

          {/* Expanded Drawer Content */}
          {showSyncDrawer && (
            <div className="pt-2 pb-1 px-1 space-y-3 text-xs border-t border-neutral-800/80 animate-in fade-in duration-200">
              {/* Earphone Delay Trim Slider */}
              <div className="space-y-1.5 bg-neutral-900/70 p-3 rounded-xl border border-neutral-800/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-neutral-200 font-medium">
                    <Headphones className="w-3.5 h-3.5 text-neutral-400" />
                    <span>Earphone Delay Trim</span>
                  </div>
                  <span className="font-mono text-emerald-400 text-xs">
                    {delayTrimMs > 0 ? `+${delayTrimMs}` : delayTrimMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min="-200"
                  max="200"
                  step="5"
                  value={delayTrimMs}
                  onChange={(e) => onDelayTrimChange(parseInt(e.target.value, 10))}
                  aria-label="Bluetooth earphone delay trim"
                  className="w-full h-1 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
                />
                <div className="flex justify-between text-[10px] text-neutral-400">
                  <span>-200ms (Lead)</span>
                  <button
                    type="button"
                    onClick={() => onDelayTrimChange(0)}
                    className="text-neutral-300 hover:underline"
                  >
                    Reset (0ms)
                  </button>
                  <span>+200ms (Lag)</span>
                </div>
              </div>

              {/* Real-time Telemetry Stats */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-neutral-900/50 border border-neutral-800/50">
                  <span className="block text-[10px] text-neutral-400 uppercase">Ping (RTT)</span>
                  <span className="font-mono text-xs font-semibold text-neutral-200">{rtt} ms</span>
                </div>
                <div className="p-2 rounded-xl bg-neutral-900/50 border border-neutral-800/50">
                  <span className="block text-[10px] text-neutral-400 uppercase">Offset</span>
                  <span className="font-mono text-xs font-semibold text-neutral-200">{offset} ms</span>
                </div>
                <div className="p-2 rounded-xl bg-neutral-900/50 border border-neutral-800/50">
                  <span className="block text-[10px] text-neutral-400 uppercase">Sync Action</span>
                  <span className="font-mono text-xs font-semibold text-emerald-400 capitalize">
                    {driftInfo.action}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </footer>

      {/* Connection & Share Modal */}
      {showPartnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Srisham Connection</h3>
              <button
                type="button"
                onClick={() => setShowPartnerModal(false)}
                className="text-neutral-400 hover:text-white text-xs px-2 py-1 rounded-lg bg-neutral-800"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-neutral-300">
              Send this 1-tap link to Her. When she opens it on her iPhone, she instantly syncs into your private room with zero setup!
            </p>

            <button
              type="button"
              onClick={handleCopyHerLink}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Link Copied to Clipboard!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" />
                  <span>Copy 1-Tap Link for Her</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
