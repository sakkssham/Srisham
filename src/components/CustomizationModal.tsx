/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Compass, Info } from 'lucide-react';
import { MoodSelector } from './MoodSelector.js';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { StaggerItem, StaggerList } from './ui/MotionPrimitives.js';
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
    { id: 'cover', label: 'Pure cover', desc: 'Calm square artwork' },
    { id: 'vinyl', label: 'Vinyl disc', desc: 'Slow turntable rotation' },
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
    { id: 'bass', name: 'Warm bass', desc: 'Deeper low end' },
    { id: 'vocal', name: 'Vocal', desc: 'Intimate voice clarity' },
    { id: 'lofi', name: 'Late night', desc: 'Softened highs' },
  ];

  const body = (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
      <div className="space-y-8">
        <div className="surface-flat flex items-center justify-between gap-4 rounded-[20px] p-5">
          <div className="min-w-0">
            <div className="text-[15px] font-medium text-white">Ambient wash</div>
            <div className="mt-1 text-[13px] leading-snug text-white/62">
              {ambientAtmosphere
                ? activeAtmosphereProfileLabel
                  ? `Subtle cover tint on Listen · ${activeAtmosphereProfileLabel}`
                  : 'Soft cover tint behind the Listen player'
                : 'Pure near-black backdrop'}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ambientAtmosphere}
            aria-label="Toggle ambient wash"
            onClick={() => onToggleAmbientAtmosphere(!ambientAtmosphere)}
            className="flex h-7 w-12 min-h-[44px] min-w-[48px] shrink-0 cursor-pointer items-center py-2"
          >
            <span
              className="flex h-7 w-12 items-center rounded-full p-1 transition-colors duration-200"
              style={{
                backgroundColor: ambientAtmosphere ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
              }}
            >
              <motion.span
                layout
                transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                className={`block h-5 w-5 rounded-full bg-white ${
                  ambientAtmosphere ? 'ml-auto' : 'mr-auto'
                }`}
              />
            </span>
          </button>
        </div>

        <MoodSelector currentMood={currentMood} onChangeMood={onChangeMood} />

        {needsMotionPermission && (
          <div className="surface-flat flex items-center justify-between gap-3 rounded-[20px] p-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-medium text-white">
                <Compass className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span>Motion reflections</span>
              </div>
              <div className="mt-0.5 text-[13px] text-white/62">
                {motionStatus === 'granted'
                  ? 'Motion reflections active on this iPhone.'
                  : motionStatus === 'denied'
                  ? 'Motion permission was declined.'
                  : 'iOS asks for one tap to enable subtle gyroscope reflections.'}
              </div>
            </div>
            {motionStatus !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestMotion}
                className="min-h-[44px] shrink-0 cursor-pointer rounded-full bg-white/10 px-4 py-2 text-[13px] font-medium text-white"
              >
                Enable
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-8">
        <div className="space-y-3.5">
          <span className="type-label block">Artwork style</span>
          <StaggerList className="grid grid-cols-2 gap-3.5">
            {visualizers
              .filter((v) => !v.hidden)
              .map((v, idx) => {
                const isSelected = currentVisualizer === v.id;
                return (
                  <StaggerItem key={v.id} index={idx}>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={() => onChangeVisualizer(v.id)}
                      className="surface-flat flex min-h-[78px] w-full cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition-colors"
                      style={{
                        backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                        borderColor: isSelected ? 'var(--accent-border)' : undefined,
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[15px] font-medium text-white">{v.label}</span>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0" strokeWidth={1.8} style={{ color: 'var(--accent)' }} />
                        )}
                      </div>
                      <div className="mt-1.5 text-[13px] text-white/62">{v.desc}</div>
                    </motion.button>
                  </StaggerItem>
                );
              })}
          </StaggerList>
          {!spectrumSupported && (
            <p className="flex items-start gap-2 text-[13px] leading-relaxed text-white/50">
              <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} />
              <span>
                Live audio spectrum is hidden in lock-screen safe mode on iOS. Enable “Visual effects: Full” in Settings to opt in.
              </span>
            </p>
          )}
        </div>

        <div className="space-y-3.5">
          <span className="type-label block">Sound tuning</span>
          {eqSupported ? (
            <StaggerList className="grid grid-cols-2 gap-3.5">
              {eqPresets.map((eq, idx) => {
                const isSelected = currentEq === eq.id;
                return (
                  <StaggerItem key={eq.id} index={idx}>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={() => onChangeEq(eq.id)}
                      className="surface-flat flex min-h-[78px] w-full cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition-colors"
                      style={{
                        backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                        borderColor: isSelected ? 'var(--accent-border)' : undefined,
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[15px] font-medium text-white">{eq.name}</span>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0" strokeWidth={1.8} style={{ color: 'var(--accent)' }} />
                        )}
                      </div>
                      <div className="mt-1.5 text-[13px] text-white/62">{eq.desc}</div>
                    </motion.button>
                  </StaggerItem>
                );
              })}
            </StaggerList>
          ) : (
            <div className="surface-flat rounded-[20px] p-5 text-[13px] leading-relaxed text-white/62">
              Direct hardware audio output is active to protect lock-screen playback reliability
              {isIos ? ' on iPhone Safari' : ''}. Custom EQ presets are hidden while Web Audio routing is bypassed.
            </div>
          )}
        </div>

        <div className="surface-flat flex items-center justify-between gap-4 rounded-[20px] p-5">
          <div>
            <div className="text-[15px] font-medium text-white">Dedicated note whispers</div>
            <div className="mt-1 text-[13px] text-white/62">
              Show song dedications softly over the artwork
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showLyrics}
            aria-label="Toggle dedicated note whispers"
            onClick={() => onToggleLyrics(!showLyrics)}
            className="flex h-7 w-12 min-h-[44px] min-w-[48px] shrink-0 cursor-pointer items-center py-2"
          >
            <span
              className="flex h-7 w-12 items-center rounded-full p-1 transition-colors duration-200"
              style={{
                backgroundColor: showLyrics ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
              }}
            >
              <motion.span
                layout
                transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                className={`block h-5 w-5 rounded-full bg-white ${
                  showLyrics ? 'ml-auto' : 'mr-auto'
                }`}
              />
            </span>
          </button>
        </div>

        {!hasHaptics && (
          <p className="text-[13px] leading-relaxed text-white/50">
            Note: Safari on iOS does not expose hardware vibration to web apps. Live heartbeat pulses use a gentle visual and soft audio pulse fallback here.
          </p>
        )}
      </div>
    </div>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage title="Mood" subtitle="Tone, cover style & sound">
        {body}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Mood"
      subtitle="Tone, cover style & sound"
      variant={variant}
    >
      {body}
    </LiquidGlassSheet>
  );
};
