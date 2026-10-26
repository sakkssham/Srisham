/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { Crown, Sparkles, Radio } from 'lucide-react';

interface SegmentedControllerSwitchProps {
  myIdentity: UserIdentity;
  myChoice: UserIdentity | null;
  partnerChoice: UserIdentity | null;
  activeController: UserIdentity | null;
  onSelectChoice: (choice: UserIdentity) => void;
  partnerConnected: boolean;
}

export const SegmentedControllerSwitch: React.FC<SegmentedControllerSwitchProps> = ({
  myIdentity,
  activeController,
  onSelectChoice,
  partnerConnected,
}) => {
  const currentDJ = activeController || 'SAKSHAM';
  const isSakshamActive = currentDJ === 'SAKSHAM';
  const isHerActive = currentDJ === 'HER';

  return (
    <div className="w-full flex flex-col items-center gap-2">
      {/* Container Card */}
      <div className="w-full bg-neutral-900/90 p-3 rounded-2xl border border-neutral-800 shadow-xl backdrop-blur-md space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[11px] font-bold tracking-wider uppercase text-neutral-300">
              Active Player (DJ)
            </span>
          </div>
          <span className="text-[10px] text-neutral-400">
            Tap either name to switch DJ
          </span>
        </div>

        {/* The 2-Person Player Selector */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* SAKSHAM Button */}
          <button
            type="button"
            aria-pressed={isSakshamActive}
            onClick={() => onSelectChoice('SAKSHAM')}
            className={`relative flex flex-col items-center justify-center py-3 px-3 rounded-xl font-bold tracking-wide transition-all duration-200 active:scale-[0.98] min-h-[58px] cursor-pointer ${
              isSakshamActive
                ? 'bg-gradient-to-r from-emerald-500 to-emerald-400 text-neutral-950 shadow-lg shadow-emerald-500/25 ring-2 ring-emerald-300'
                : 'bg-neutral-800/70 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-neutral-700/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-sm sm:text-base font-black">
              {isSakshamActive ? (
                <Crown className="w-4 h-4 fill-current text-neutral-950 shrink-0" />
              ) : null}
              <span>SAKSHAM</span>
              {myIdentity === 'SAKSHAM' && (
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                  isSakshamActive ? 'bg-neutral-950/20 text-neutral-900' : 'bg-neutral-700 text-neutral-300'
                }`}>
                  You
                </span>
              )}
            </div>

            <span
              className={`text-[10px] mt-0.5 font-medium ${
                isSakshamActive
                  ? 'text-neutral-900/90 font-bold flex items-center gap-1'
                  : 'text-neutral-400'
              }`}
            >
              {isSakshamActive ? (
                <>
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Now Playing (DJ)</span>
                </>
              ) : (
                'Tap to switch to Saksham'
              )}
            </span>
          </button>

          {/* HER Button */}
          <button
            type="button"
            aria-pressed={isHerActive}
            onClick={() => onSelectChoice('HER')}
            className={`relative flex flex-col items-center justify-center py-3 px-3 rounded-xl font-bold tracking-wide transition-all duration-200 active:scale-[0.98] min-h-[58px] cursor-pointer ${
              isHerActive
                ? 'bg-gradient-to-r from-emerald-500 to-emerald-400 text-neutral-950 shadow-lg shadow-emerald-500/25 ring-2 ring-emerald-300'
                : 'bg-neutral-800/70 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-neutral-700/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-sm sm:text-base font-black">
              {isHerActive ? (
                <Crown className="w-4 h-4 fill-current text-neutral-950 shrink-0" />
              ) : null}
              <span>HER</span>
              {myIdentity === 'HER' && (
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                  isHerActive ? 'bg-neutral-950/20 text-neutral-900' : 'bg-neutral-700 text-neutral-300'
                }`}>
                  You
                </span>
              )}
            </div>

            <span
              className={`text-[10px] mt-0.5 font-medium ${
                isHerActive
                  ? 'text-neutral-900/90 font-bold flex items-center gap-1'
                  : 'text-neutral-400'
              }`}
            >
              {isHerActive ? (
                <>
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Now Playing (DJ)</span>
                </>
              ) : (
                'Tap to switch to Her'
              )}
            </span>
          </button>
        </div>

        {/* Sync Status Banner */}
        <div className="text-[11px] text-neutral-400 text-center flex items-center justify-center gap-1 pt-0.5">
          <span>Synced across both phones</span>
          <span className="text-neutral-600">•</span>
          <span className="text-neutral-300 font-medium">
            {currentDJ === myIdentity ? 'You are the DJ' : `${currentDJ} is the DJ`}
          </span>
        </div>
      </div>
    </div>
  );
};
