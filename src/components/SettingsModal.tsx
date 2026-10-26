/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { Settings, Shield, User, RotateCcw, Key, X, Smartphone, Check } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  pairingSecret: string;
  onUpdateIdentity: (identity: UserIdentity) => void;
  onResetSession: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  myIdentity,
  pairingSecret,
  onUpdateIdentity,
  onResetSession,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopySecret = () => {
    navigator.clipboard.writeText(pairingSecret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/90 backdrop-blur-md">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-6 text-neutral-100">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-bold text-white">Session Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Identity Switch */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Active Device Identity
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onUpdateIdentity('SAKSHAM')}
              className={`py-3 px-4 rounded-xl border font-bold text-xs transition ${
                myIdentity === 'SAKSHAM'
                  ? 'border-emerald-500 bg-emerald-500/15 text-white'
                  : 'border-neutral-800 bg-neutral-950/40 text-neutral-400 hover:bg-neutral-800'
              }`}
            >
              SAKSHAM (Android)
            </button>
            <button
              type="button"
              onClick={() => onUpdateIdentity('HER')}
              className={`py-3 px-4 rounded-xl border font-bold text-xs transition ${
                myIdentity === 'HER'
                  ? 'border-emerald-500 bg-emerald-500/15 text-white'
                  : 'border-neutral-800 bg-neutral-950/40 text-neutral-400 hover:bg-neutral-800'
              }`}
            >
              HER (iPhone)
            </button>
          </div>
        </div>

        {/* Shared Secret Display & Copy */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Shared Pairing Secret
          </label>
          <div className="flex items-center gap-2 p-3 bg-neutral-950 rounded-xl border border-neutral-800">
            <span className="font-mono text-xs text-neutral-300 flex-1 truncate">
              {pairingSecret}
            </span>
            <button
              type="button"
              onClick={handleCopySecret}
              className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 text-xs font-medium rounded-lg text-neutral-200 transition shrink-0"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <p className="text-[11px] text-neutral-400">
            Share this secret securely with your partner. Must match on both devices.
          </p>
        </div>

        {/* Reset Pairing */}
        <div className="pt-2 border-t border-neutral-800/80 space-y-2">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset local device pairing and identity?')) {
                onResetSession();
                onClose();
              }
            }}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-950/40 hover:bg-rose-950/70 border border-rose-800/40 text-rose-300 text-xs font-semibold transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Local Device Pairing</span>
          </button>
        </div>
      </div>
    </div>
  );
};
