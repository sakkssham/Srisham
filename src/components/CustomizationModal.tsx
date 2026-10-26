/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Palette, Sliders, Disc, Sparkles, X, Check, Volume2 } from 'lucide-react';

export type AppTheme = 'emerald' | 'purple' | 'coral' | 'cyan' | 'amber';
export type VisualizerStyle = 'vinyl' | 'rings' | 'cover';
export type AudioEqPreset = 'flat' | 'bass' | 'vocal' | 'lofi';

interface CustomizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTheme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  currentVisualizer: VisualizerStyle;
  onChangeVisualizer: (style: VisualizerStyle) => void;
  currentEq: AudioEqPreset;
  onChangeEq: (eq: AudioEqPreset) => void;
  showLyrics: boolean;
  onToggleLyrics: (show: boolean) => void;
}

export const CustomizationModal: React.FC<CustomizationModalProps> = ({
  isOpen,
  onClose,
  currentTheme,
  onChangeTheme,
  currentVisualizer,
  onChangeVisualizer,
  currentEq,
  onChangeEq,
  showLyrics,
  onToggleLyrics,
}) => {
  if (!isOpen) return null;

  const themes: { id: AppTheme; name: string; color: string; hex: string }[] = [
    { id: 'emerald', name: 'Spotify Emerald', color: 'bg-emerald-500', hex: '#10b981' },
    { id: 'purple', name: 'Midnight Violet', color: 'bg-purple-500', hex: '#a855f7' },
    { id: 'coral', name: 'Sunset Coral', color: 'bg-rose-500', hex: '#f43f5e' },
    { id: 'cyan', name: 'Cyber Cyan', color: 'bg-cyan-500', hex: '#06b6d4' },
    { id: 'amber', name: 'Warm Amber', color: 'bg-amber-500', hex: '#f59e0b' },
  ];

  const eqPresets: { id: AudioEqPreset; name: string; desc: string }[] = [
    { id: 'flat', name: 'Balanced', desc: 'Natural sound output' },
    { id: 'bass', name: 'Bass Boost', desc: 'Enhanced warm low frequencies' },
    { id: 'vocal', name: 'Vocal Clarity', desc: 'Lifted mids and acoustic presence' },
    { id: 'lofi', name: 'Late Night Chill', desc: 'Soft high-end roll-off for bedtime' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-neutral-950/90 backdrop-blur-md">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 text-neutral-100 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-neutral-800 rounded-xl text-neutral-200">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">App Customization</h2>
              <p className="text-[11px] text-neutral-400">Personalize themes, visualizers &amp; audio</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Theme Color Palette */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Accent Theme Color
          </label>
          <div className="grid grid-cols-2 gap-2">
            {themes.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition ${
                  currentTheme === t.id
                    ? 'bg-neutral-800 border-neutral-600 text-white shadow-sm'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-400 hover:bg-neutral-800/60'
                }`}
              >
                <span className={`w-4 h-4 rounded-full ${t.color} shrink-0 flex items-center justify-center`}>
                  {currentTheme === t.id && <Check className="w-2.5 h-2.5 text-neutral-950 stroke-[3]" />}
                </span>
                <span className="text-xs font-semibold">{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Visualizer Style */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Player Visualizer Style
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'vinyl', label: 'Vinyl Disc' },
              { id: 'rings', label: 'Pulse Rings' },
              { id: 'cover', label: 'Clean Art' },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onChangeVisualizer(v.id as VisualizerStyle)}
                className={`py-2 px-2 rounded-xl border text-xs font-semibold text-center transition ${
                  currentVisualizer === v.id
                    ? 'bg-neutral-800 border-neutral-600 text-white'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-400 hover:bg-neutral-800/60'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Audio Equalizer Preset */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-neutral-400" />
            <span>Audio Tuning / EQ Preset</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {eqPresets.map((eq) => (
              <button
                key={eq.id}
                type="button"
                onClick={() => onChangeEq(eq.id)}
                className={`p-2.5 rounded-xl border text-left transition ${
                  currentEq === eq.id
                    ? 'bg-neutral-800 border-neutral-600 text-white'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-400 hover:bg-neutral-800/60'
                }`}
              >
                <div className="text-xs font-bold text-white">{eq.name}</div>
                <div className="text-[10px] text-neutral-400 mt-0.5">{eq.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Synced Lyrics Overlay Toggle */}
        <div className="flex items-center justify-between p-3 rounded-2xl bg-neutral-950/80 border border-neutral-800">
          <div>
            <div className="text-xs font-bold text-white">Show Song Lyrics &amp; Notes</div>
            <div className="text-[10px] text-neutral-400">Displays synced verses on player view</div>
          </div>
          <button
            type="button"
            onClick={() => onToggleLyrics(!showLyrics)}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 ${
              showLyrics ? 'bg-emerald-500' : 'bg-neutral-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                showLyrics ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold rounded-xl transition"
        >
          Save &amp; Close
        </button>
      </div>
    </div>
  );
};
