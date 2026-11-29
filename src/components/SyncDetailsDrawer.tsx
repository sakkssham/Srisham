/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Gauge, Sliders, Info, Zap } from 'lucide-react';
import { DriftEvaluation } from '../lib/sync-clock.js';

interface SyncDetailsDrawerProps {
  rtt: number;
  offset: number;
  driftInfo: DriftEvaluation;
  delayTrimMs: number;
  onDelayTrimChange: (val: number) => void;
  sourceType: 'test' | 'stream' | 'spotify';
}

export const SyncDetailsDrawer: React.FC<SyncDetailsDrawerProps> = ({
  rtt,
  offset,
  driftInfo,
  delayTrimMs,
  onDelayTrimChange,
  sourceType,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const absDrift = Math.abs(driftInfo.driftMs);
  const statusColor =
    absDrift < 40
      ? 'text-emerald-400'
      : absDrift <= 1500
      ? 'text-amber-400'
      : 'text-rose-400';

  const statusLabel =
    absDrift < 40
      ? 'Locked (< 40ms)'
      : absDrift <= 1500
      ? `Nudging (rate: ${driftInfo.suggestedPlaybackRate}x)`
      : 'Hard Seeking';

  return (
    <div className="w-full liquid-glass-card rounded-2xl overflow-hidden shadow-xl transition-all relative">
      <div className="specular-glint" />

      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-white/80 hover:text-white transition cursor-pointer relative z-10"
      >
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-emerald-300" />
          <span>Sync telemetry &amp; earphone trim</span>
          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono liquid-glass-pill border border-white/10 ${statusColor}`}>
            {absDrift}ms drift
          </span>
        </div>
        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-1 space-y-4 border-t border-white/10 text-xs text-white/80 relative z-10">
          {/* Telemetry Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white/[0.04] p-2.5 rounded-xl border border-white/10 flex flex-col items-center text-center backdrop-blur-md">
              <span className="text-[10px] text-white/50 uppercase font-semibold">Round Trip (RTT)</span>
              <span className="text-sm font-mono font-bold text-white mt-1">{rtt} ms</span>
              <span className="text-[9px] text-white/40 mt-0.5">Every 3s ping</span>
            </div>

            <div className="bg-white/[0.04] p-2.5 rounded-xl border border-white/10 flex flex-col items-center text-center backdrop-blur-md">
              <span className="text-[10px] text-white/50 uppercase font-semibold">Clock Offset</span>
              <span className="text-sm font-mono font-bold text-white mt-1">
                {offset >= 0 ? `+${offset}` : offset} ms
              </span>
              <span className="text-[9px] text-white/40 mt-0.5">Best of 8 RTT</span>
            </div>

            <div className="bg-white/[0.04] p-2.5 rounded-xl border border-white/10 flex flex-col items-center text-center backdrop-blur-md">
              <span className="text-[10px] text-white/50 uppercase font-semibold">Drift State</span>
              <span className={`text-xs font-mono font-bold mt-1 ${statusColor}`}>
                {driftInfo.driftMs >= 0 ? `+${driftInfo.driftMs}` : driftInfo.driftMs} ms
              </span>
              <span className="text-[9px] text-white/40 mt-0.5">{statusLabel}</span>
            </div>
          </div>

          {/* Bluetooth Earphone Manual Delay Trim Slider */}
          <div className="bg-white/[0.04] p-3.5 rounded-2xl border border-white/10 space-y-2 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sliders className="w-3.5 h-3.5 text-cyan-300" />
                <span>Bluetooth Earphone Delay Trim</span>
              </div>
              <span className="font-mono text-xs font-bold text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded-lg border border-cyan-400/40">
                {delayTrimMs > 0 ? `+${delayTrimMs}` : delayTrimMs} ms
              </span>
            </div>

            <p className="text-[11px] text-white/60 leading-relaxed">
              Wireless earbuds (AirPods, Galaxy Buds) add 100–300 ms of hardware audio latency that software cannot detect. Adjust this slider so you and your partner hear beat clicks at the exact same instant.
            </p>

            <div className="flex items-center gap-3 pt-1">
              <span className="text-[10px] text-white/50 font-mono">-500ms</span>
              <input
                type="range"
                min="-500"
                max="500"
                step="10"
                value={delayTrimMs}
                onChange={(e) => onDelayTrimChange(parseInt(e.target.value, 10))}
                className="liquid-range w-full cursor-pointer h-1.5 rounded-lg"
                aria-label="Bluetooth Earphone Delay Trim Slider"
              />
              <span className="text-[10px] text-white/50 font-mono">+500ms</span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onDelayTrimChange(0)}
                className="text-[10px] text-white/50 hover:text-white underline cursor-pointer"
              >
                Reset to 0 ms
              </button>
            </div>
          </div>

          {/* Honest Quota & Architecture Note */}
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/5 text-[11px] text-white/50">
            <Info className="w-4 h-4 text-white/40 shrink-0 mt-0.5" />
            <p className="leading-snug">
              {sourceType === 'test'
                ? 'Test mode plays synthesized precision-clicked audio directly in browser. Latency is measured honestly against the server clock.'
                : sourceType === 'stream'
                ? 'Direct Stream mode plays high-fidelity web audio directly inside both browsers in sub-second sync with drift compensation.'
                : 'Spotify mode controls your native Spotify app via Spotify Connect. Polling runs every 3–4 seconds to prevent 429 quota exhaustion.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
