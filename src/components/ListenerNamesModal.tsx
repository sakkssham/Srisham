/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { Check, RotateCcw } from 'lucide-react';
import { triggerHeartbeatHaptic } from '../lib/haptic-heartbeat.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';

interface ListenerNamesModalProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  currentNames: {
    SAKSHAM: string;
    HER: string;
  };
  onSaveNames: (names: { SAKSHAM: string; HER: string }) => void;
  onResetNames: () => void;
  variant?: 'page' | 'sheet' | 'panel';
}

export const ListenerNamesModal: React.FC<ListenerNamesModalProps> = ({
  isOpen,
  onClose,
  myIdentity,
  currentNames,
  onSaveNames,
  onResetNames,
  variant = 'page',
}) => {
  const [sakshamName, setSakshamName] = useState(currentNames.SAKSHAM || 'Him');
  const [herName, setHerName] = useState(currentNames.HER || 'Her');
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSakshamName(currentNames.SAKSHAM || 'Him');
      setHerName(currentNames.HER || 'Her');
      setShowSavedFeedback(false);
    }
  }, [isOpen, currentNames]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalSaksham = sakshamName.trim() || 'Him';
    const finalHer = herName.trim() || 'Her';

    onSaveNames({
      SAKSHAM: finalSaksham,
      HER: finalHer,
    });

    triggerHeartbeatHaptic({ pattern: 'physiological', strength: 'gentle' });
    setShowSavedFeedback(true);
    window.setTimeout(() => {
      setShowSavedFeedback(false);
      if (variant === 'sheet') onClose();
    }, 850);
  };

  const handleResetToFixed = () => {
    setSakshamName('Him');
    setHerName('Her');
    onResetNames();
    triggerHeartbeatHaptic({ pattern: 'physiological', strength: 'normal' });
    setShowSavedFeedback(true);
    window.setTimeout(() => {
      setShowSavedFeedback(false);
      if (variant === 'sheet') onClose();
    }, 850);
  };

  const body = (
    <form onSubmit={handleSave} className="max-w-[520px] mx-auto space-y-6 pt-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="liquid-glass-inner p-4 rounded-[24px] space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="first-listener-input" className="type-micro">
              First Listener
            </label>
            {myIdentity === 'SAKSHAM' && (
              <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                This phone
              </span>
            )}
          </div>
          <input
            id="first-listener-input"
            type="text"
            value={sakshamName}
            onChange={(e) => setSakshamName(e.target.value)}
            placeholder="Him"
            maxLength={24}
            className="w-full px-4 py-3 min-h-[44px] rounded-[16px] bg-black/25 text-[15px] font-medium text-white/94 placeholder:text-white/38 focus:bg-black/35 transition-colors"
            style={{ boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.32)' }}
          />
        </div>

        <div className="liquid-glass-inner p-4 rounded-[24px] space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="second-listener-input" className="type-micro">
              Second Listener
            </label>
            {myIdentity === 'HER' && (
              <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                This phone
              </span>
            )}
          </div>
          <input
            id="second-listener-input"
            type="text"
            value={herName}
            onChange={(e) => setHerName(e.target.value)}
            placeholder="Her"
            maxLength={24}
            className="w-full px-4 py-3 min-h-[44px] rounded-[16px] bg-black/25 text-[15px] font-medium text-white/94 placeholder:text-white/38 focus:bg-black/35 transition-colors"
            style={{ boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.32)' }}
          />
        </div>
      </div>

      <div className="pt-1 space-y-3">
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
          {showSavedFeedback ? (
            <>
              <Check className="w-4 h-4 stroke-[2.2]" />
              <span>Saved across both phones</span>
            </>
          ) : (
            <span>Save names</span>
          )}
        </button>

        <button
          type="button"
          onClick={handleResetToFixed}
          className="liquid-glass-inner glass-press w-full py-3 px-4 min-h-[44px] rounded-full text-[12px] font-medium text-white/72 hover:text-white/94 flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 stroke-[1.75]" />
          <span>Reset to Him &amp; Her</span>
        </button>
      </div>
    </form>
  );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage title="Names" subtitle="Shown across both phones">
        {body}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Names"
      subtitle="Shown across both phones"
      variant={variant}
    >
      {body}
    </LiquidGlassSheet>
  );
};
