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
      <div className="w-full surface-card p-4 rounded-[20px] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
            <span className="text-[14px] font-medium text-white">Active controller</span>
          </div>
          <span className="text-[13px] text-white/38">Tap a name to switch</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={isSakshamActive}
            onClick={() => onSelectChoice('SAKSHAM')}
            className={`relative flex flex-col items-center justify-center py-3 px-3 rounded-[12px] transition active:scale-[0.98] min-h-[60px] cursor-pointer border ${
              isSakshamActive
                ? 'bg-white text-[#09090B] border-white'
                : 'bg-[#09090B] hover:border-white/[0.16] text-white/80 border-white/[0.08]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[14px] font-medium">
              {isSakshamActive && <Crown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />}
              <span>Saksham</span>
              {myIdentity === 'SAKSHAM' && (
                <span
                  className={`text-[13px] px-2 py-0.5 rounded-full ${
                    isSakshamActive ? 'bg-black/10 text-[#09090B]' : 'bg-white/[0.06] text-white/62'
                  }`}
                >
                  You
                </span>
              )}
            </div>
            <span
              className={`text-[13px] mt-0.5 ${
                isSakshamActive ? 'text-[#09090B]/70' : 'text-white/38'
              }`}
            >
              {isSakshamActive ? 'In control' : 'Switch control'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={isHerActive}
            onClick={() => onSelectChoice('HER')}
            className={`relative flex flex-col items-center justify-center py-3 px-3 rounded-[12px] transition active:scale-[0.98] min-h-[60px] cursor-pointer border ${
              isHerActive
                ? 'bg-white text-[#09090B] border-white'
                : 'bg-[#09090B] hover:border-white/[0.16] text-white/80 border-white/[0.08]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[14px] font-medium">
              {isHerActive && <Crown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />}
              <span>Partner</span>
              {myIdentity === 'HER' && (
                <span
                  className={`text-[13px] px-2 py-0.5 rounded-full ${
                    isHerActive ? 'bg-black/10 text-[#09090B]' : 'bg-white/[0.06] text-white/62'
                  }`}
                >
                  You
                </span>
              )}
            </div>
            <span
              className={`text-[13px] mt-0.5 ${
                isHerActive ? 'text-[#09090B]/70' : 'text-white/38'
              }`}
            >
              {isHerActive ? 'In control' : 'Switch control'}
            </span>
          </button>
        </div>

        <div className="text-[13px] text-white/62 text-center flex items-center justify-center gap-1.5 pt-0.5">
          <span>Synced across both phones</span>
          <span className="text-white/38">·</span>
          <span className="text-white font-medium">
            {currentDJ === myIdentity ? 'You are controlling' : 'Partner is controlling'}
          </span>
        </div>
      </div>
    </div>
  );
};
