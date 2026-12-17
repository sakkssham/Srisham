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
      ? 'text-white'
      : absDrift <= 1500
      ? 'text-amber-300'
      : 'text-rose-300';

  const statusLabel =
    absDrift < 40
      ? 'Locked (< 40ms)'
      : absDrift <= 1500
      ? `Nudging (${driftInfo.suggestedPlaybackRate}x)`
      : 'Seeking';

  return (
    <div className="w-full surface-card rounded-[20px] overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-[14px] font-medium text-white/80 hover:text-white transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <Gauge className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
          <span>Sync telemetry and earphone trim</span>
          <span className={`px-2.5 py-0.5 rounded-full text-[13px] tabular-nums bg-[#09090B] border border-white/[0.08] ${statusColor}`}>
            {absDrift}ms
          </span>
        </div>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-white/62" strokeWidth={1.6} />
        ) : (
          <ChevronDown className="w-4 h-4 text-white/62" strokeWidth={1.6} />
        )}
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-3 space-y-4 border-t border-white/[0.08] text-[13px] text-white/62">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-[#09090B] p-3 rounded-[12px] border border-white/[0.08] flex flex-col items-center text-center">
              <span className="text-[13px] text-white/62">Round trip</span>
              <span className="text-[14px] tabular-nums font-medium text-white mt-1">{rtt} ms</span>
            </div>

            <div className="bg-[#09090B] p-3 rounded-[12px] border border-white/[0.08] flex flex-col items-center text-center">
              <span className="text-[13px] text-white/62">Clock offset</span>
              <span className="text-[14px] tabular-nums font-medium text-white mt-1">
                {offset >= 0 ? `+${offset}` : offset} ms
              </span>
            </div>

            <div className="bg-[#09090B] p-3 rounded-[12px] border border-white/[0.08] flex flex-col items-center text-center">
              <span className="text-[13px] text-white/62">Drift</span>
              <span className={`text-[14px] tabular-nums font-medium mt-1 ${statusColor}`}>
                {driftInfo.driftMs >= 0 ? `+${driftInfo.driftMs}` : driftInfo.driftMs} ms
              </span>
              <span className="text-[13px] text-white/38 mt-0.5">{statusLabel}</span>
            </div>
          </div>

          <div className="bg-[#09090B] p-4 rounded-[12px] border border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[14px] font-medium text-white">
                <Sliders className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                <span>Bluetooth earphone delay trim</span>
              </div>
              <span className="tabular-nums text-[13px] font-medium text-[var(--accent)]">
                {delayTrimMs > 0 ? `+${delayTrimMs}` : delayTrimMs} ms
              </span>
            </div>

            <p className="text-[13px] text-white/62 leading-relaxed">
              Wireless earbuds add 100–300 ms of hardware audio latency. Adjust so both phones hear beats together.
            </p>

            <div className="flex items-center gap-3 pt-1">
              <span className="text-[13px] text-white/38 tabular-nums">-500</span>
              <input
                type="range"
                min="-500"
                max="500"
                step="10"
                value={delayTrimMs}
                onChange={(e) => onDelayTrimChange(parseInt(e.target.value, 10))}
                className="liquid-range w-full cursor-pointer h-1.5 rounded-full"
                aria-label="Bluetooth earphone delay trim slider"
              />
              <span className="text-[13px] text-white/38 tabular-nums">+500</span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onDelayTrimChange(0)}
                className="text-[13px] text-white/62 hover:text-white underline cursor-pointer"
              >
                Reset to 0 ms
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-[12px] bg-[#09090B] border border-white/[0.08] text-[13px] text-white/62">
            <Info className="w-4 h-4 text-white/38 shrink-0 mt-0.5" strokeWidth={1.6} />
            <p className="leading-relaxed">
              {sourceType === 'test'
                ? 'Test mode plays synthesized click audio directly in the browser.'
                : sourceType === 'stream'
                ? 'Direct stream mode plays audio in both browsers with sub-second drift compensation.'
                : 'Spotify mode controls your native Spotify app via Spotify Connect.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
