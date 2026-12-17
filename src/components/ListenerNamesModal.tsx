/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
    <form onSubmit={handleSave} className="mx-auto max-w-[520px] space-y-8 pt-4">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="surface-flat space-y-3 rounded-[20px] p-5">
          <div className="flex items-center justify-between">
            <label htmlFor="first-listener-input" className="type-label">
              First listener
            </label>
            {myIdentity === 'SAKSHAM' && (
              <span className="text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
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
            className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-base font-medium text-white placeholder:text-white/38 focus:border-white/25"
          />
        </div>

        <div className="surface-flat space-y-3 rounded-[20px] p-5">
          <div className="flex items-center justify-between">
            <label htmlFor="second-listener-input" className="type-label">
              Second listener
            </label>
            {myIdentity === 'HER' && (
              <span className="text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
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
            className="min-h-[46px] w-full rounded-[12px] border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-base font-medium text-white placeholder:text-white/38 focus:border-white/25"
          />
        </div>
      </div>

      <div className="space-y-3.5 pt-1">
        <motion.button
          type="submit"
          whileTap={{ scale: 0.98 }}
          className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-medium text-[#09090B] hover:bg-white/92"
        >
          <AnimatePresence mode="wait" initial={false}>
            {showSavedFeedback ? (
              <motion.span
                key="saved"
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 460, damping: 26 }}
                className="flex items-center gap-2"
              >
                <Check className="h-4 w-4" strokeWidth={2} />
                <span>Saved across both phones</span>
              </motion.span>
            ) : (
              <motion.span
                key="idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
              >
                Save names
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>

        <button
          type="button"
          onClick={handleResetToFixed}
          className="surface-flat glass-press flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-3 text-[13px] font-medium text-white/62 hover:text-white"
        >
          <RotateCcw className="h-4 w-4" strokeWidth={1.6} />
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
