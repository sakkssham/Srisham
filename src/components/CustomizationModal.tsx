/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Check, Compass, Info } from 'lucide-react';
import { MoodSelector } from './MoodSelector.js';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { isVibrationSupported } from '../lib/haptic-heartbeat.js';

export type AppTheme = 'emerald' | 'purple' | 'coral' | 'cyan' | 'amber';
export type VisualizerStyle = 'vinyl' | 'rings' | 'cover' | 'spectrum';
export type AudioEqPreset = 'flat' | 'bass' | 'vocal' | 'lofi';

interface CustomizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentMood: LiquidGlassMood;
  onChangeMood: (mood: LiquidGlassMood) => void;
  ambientAtmosphere: boolean;
  onToggleAmbientAtmosphere: (enabled: boolean) => void;
  activeAtmosphereProfileLabel?: string;
  currentTheme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  currentVisualizer: VisualizerStyle;
  onChangeVisualizer: (style: VisualizerStyle) => void;
  currentEq: AudioEqPreset;
  onChangeEq: (eq: AudioEqPreset) => void;
  showLyrics: boolean;
  onToggleLyrics: (show: boolean) => void;
  visualEffectsFull?: boolean;
  variant?: 'page' | 'sheet' | 'panel';
}

function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export const CustomizationModal: React.FC<CustomizationModalProps> = ({
  isOpen,
  onClose,
  currentMood,
  onChangeMood,
  ambientAtmosphere,
  onToggleAmbientAtmosphere,
  activeAtmosphereProfileLabel,
  currentVisualizer,
  onChangeVisualizer,
  currentEq,
  onChangeEq,
  showLyrics,
  onToggleLyrics,
  visualEffectsFull = false,
  variant = 'page',
}) => {
  const isIos = detectIosSafari();
  const hasHaptics = isVibrationSupported();
  const eqSupported = !isIos && visualEffectsFull;
  const spectrumSupported = !isIos || visualEffectsFull;

  const [motionStatus, setMotionStatus] = useState<'idle' | 'granted' | 'denied'>('idle');
  const needsMotionPermission =
    typeof window !== 'undefined' &&
    typeof (window as any).DeviceOrientationEvent?.requestPermission === 'function';

  const handleRequestMotion = async () => {
    try {
      const res = await (window as any).DeviceOrientationEvent.requestPermission();
      setMotionStatus(res === 'granted' ? 'granted' : 'denied');
    } catch {
      setMotionStatus('denied');
    }
  };

  const visualizers: { id: VisualizerStyle; label: string; desc: string; hidden?: boolean }[] = [
    { id: 'cover', label: 'Pure Cover', desc: 'Calm square artwork' },
    { id: 'vinyl', label: 'Vinyl Disc', desc: 'Slow turntable rotation' },
    {
      id: 'spectrum',
      label: 'Spectrum',
      desc: 'Subtle frequency bars',
      hidden: !spectrumSupported,
    },
    { id: 'rings', label: 'Pulse', desc: 'Gentle atmospheric resonance' },
  ];

  const eqPresets: { id: AudioEqPreset; name: string; desc: string }[] = [
    { id: 'flat', name: 'Balanced', desc: 'Natural tuning' },
    { id: 'bass', name: 'Warm Bass', desc: 'Deeper low end' },
    { id: 'vocal', name: 'Vocal', desc: 'Intimate voice clarity' },
    { id: 'lofi', name: 'Late Night', desc: 'Softened highs' },
  ];

  const body = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 pb-2">
      {/* Left Column: Ambient Atmosphere + Mood Mode */}
      <div className="space-y-6">
        <div className="liquid-glass-inner p-4 rounded-[22px] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-white/94">Ambient Atmosphere</div>
            <div className="text-[12px] text-white/58 mt-0.5 leading-snug">
              {ambientAtmosphere
                ? activeAtmosphereProfileLabel
                  ? `Adapting blur & glow · ${activeAtmosphereProfileLabel}`
                  : 'Adapts backdrop blur & glow to the track mood'
                : 'Calm static backdrop'}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ambientAtmosphere}
            aria-label="Toggle Ambient Atmosphere"
            onClick={() => onToggleAmbientAtmosphere(!ambientAtmosphere)}
            className="glass-press w-12 h-7 min-w-[48px] rounded-full p-1 transition-colors duration-300 shrink-0 cursor-pointer"
            style={{
              backgroundColor: ambientAtmosphere ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
              boxShadow: ambientAtmosphere
                ? '0 4px 14px -2px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
                : 'inset 0 1px 2px rgba(0, 0, 0, 0.35)',
            }}
          >
            <div
              className={`w-5 h-5 rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
                ambientAtmosphere ? 'translate-x-5' : 'translate-x-0'
              }`}
              style={{
                backgroundColor: ambientAtmosphere ? 'var(--accent-ink)' : 'rgba(255, 255, 255, 0.90)',
                boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
              }}
            />
          </button>
        </div>

        <MoodSelector currentMood={currentMood} onChangeMood={onChangeMood} />

        {/* iOS Gyroscope Tilt Permission & Haptics Note */}
        {needsMotionPermission && (
          <div className="liquid-glass-inner p-4 rounded-[22px] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-white/92 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Tilt-reactive glass glint</span>
              </div>
              <div className="text-[11px] text-white/55 mt-0.5">
                {motionStatus === 'granted'
                  ? 'Motion glint active on this iPhone.'
                  : motionStatus === 'denied'
                  ? 'Motion permission was declined.'
                  : 'iOS asks for one tap to enable subtle gyroscope glass reflections.'}
              </div>
            </div>
            {motionStatus !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestMotion}
                className="px-3.5 py-2 min-h-[40px] rounded-full bg-white/[0.10] text-[12px] font-medium text-white/90 shrink-0 cursor-pointer"
              >
                Enable
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right Column: Artwork Style, Sound Tuning & Whispers */}
      <div className="space-y-6">
        <div className="space-y-3">
          <span className="type-micro block">Artwork Style</span>
          <div className="grid grid-cols-2 gap-2.5">
            {visualizers
              .filter((v) => !v.hidden)
              .map((v) => {
                const isSelected = currentVisualizer === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onChangeVisualizer(v.id)}
                    className="liquid-glass-inner glass-press p-3.5 rounded-[20px] text-left transition-all cursor-pointer"
                    style={{
                      background: isSelected
                        ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12)) 0%, color-mix(in srgb, var(--accent-soft) 32%, rgba(255,255,255,0.04)) 100%)'
                        : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-white/94">{v.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 stroke-[2]" style={{ color: 'var(--accent)' }} />
                      )}
                    </div>
                    <div className="text-[11px] text-white/50 mt-1">{v.desc}</div>
                  </button>
                );
              })}
          </div>
          {!spectrumSupported && (
            <p className="text-[11px] text-white/48 flex items-start gap-1.5 leading-relaxed">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Live audio spectrum is hidden in lock-screen safe mode on iOS. Enable “Visual effects: Full” in Settings to opt in.
              </span>
            </p>
          )}
        </div>

        <div className="space-y-3">
          <span className="type-micro block">Sound Tuning</span>
          {eqSupported ? (
            <div className="grid grid-cols-2 gap-2.5">
              {eqPresets.map((eq) => {
                const isSelected = currentEq === eq.id;
                return (
                  <button
                    key={eq.id}
                    type="button"
                    onClick={() => onChangeEq(eq.id)}
                    className="liquid-glass-inner glass-press p-3.5 rounded-[20px] text-left transition-all cursor-pointer"
                    style={{
                      background: isSelected
                        ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12)) 0%, color-mix(in srgb, var(--accent-soft) 32%, rgba(255,255,255,0.04)) 100%)'
                        : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-white/94">{eq.name}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 stroke-[2]" style={{ color: 'var(--accent)' }} />
                      )}
                    </div>
                    <div className="text-[11px] text-white/50 mt-1">{eq.desc}</div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="liquid-glass-inner p-4 rounded-[20px] text-[12px] text-white/58 leading-relaxed">
              Direct hardware audio output is active to protect lock-screen playback reliability
              {isIos ? ' on iPhone Safari' : ''}. Custom EQ presets are hidden while Web Audio routing is bypassed.
            </div>
          )}
        </div>

        <div className="liquid-glass-inner p-4 rounded-[22px] flex items-center justify-between gap-4">
          <div>
            <div className="text-[14px] font-medium text-white/94">Dedicated Note Whispers</div>
            <div className="text-[12px] text-white/58 mt-0.5">
              Show song dedications softly over the artwork
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showLyrics}
            aria-label="Toggle dedicated note whispers"
            onClick={() => onToggleLyrics(!showLyrics)}
            className="glass-press w-12 h-7 min-w-[48px] rounded-full p-1 transition-colors duration-300 shrink-0 cursor-pointer"
            style={{
              backgroundColor: showLyrics ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
              boxShadow: showLyrics
                ? '0 4px 14px -2px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
                : 'inset 0 1px 2px rgba(0, 0, 0, 0.35)',
            }}
          >
            <div
              className={`w-5 h-5 rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
                showLyrics ? 'translate-x-5' : 'translate-x-0'
              }`}
              style={{
                backgroundColor: showLyrics ? 'var(--accent-ink)' : 'rgba(255, 255, 255, 0.90)',
                boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
              }}
            />
          </button>
        </div>

        {!hasHaptics && (
          <p className="text-[11px] text-white/46 leading-relaxed">
            Note: Safari on iOS does not expose hardware vibration to web apps. Live heartbeat pulses use a gentle visual + soft audio pulse fallback here.
          </p>
        )}
      </div>
    </div>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage title="Mood & Atmosphere" subtitle="Tone, cover style & sound">
        {body}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Mood & Atmosphere"
      subtitle="Tone, cover style & sound"
      variant={variant}
    >
      {body}
    </LiquidGlassSheet>
  );
};
