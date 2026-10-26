/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { KeyRound, Smartphone, Sparkles, Check, ArrowRight, ShieldCheck, HelpCircle } from 'lucide-react';

interface SetupModalProps {
  onComplete: (identity: UserIdentity, pairingSecret: string) => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({ onComplete }) => {
  const [selectedIdentity, setSelectedIdentity] = useState<UserIdentity | null>(null);
  const [pairingSecret, setPairingSecret] = useState<string>('saksham-and-her-synctwo-private-key-2026');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const handleGenerateSecret = () => {
    // Generate a secure 24-character readable key
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let result = 'sync-';
    for (let i = 0; i < 16; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPairingSecret(result);
    setError(null);
  };

  const handleUseDefaultTestKey = () => {
    setPairingSecret('saksham-and-her-synctwo-private-key-2026');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIdentity) {
      setError('Please choose your identity: SAKSHAM or HER');
      return;
    }
    const trimmedSecret = pairingSecret.trim() || 'saksham-and-her-synctwo-private-key-2026';
    if (trimmedSecret.length < 16) {
      setError('Pairing secret must be at least 16 characters long');
      return;
    }

    setIsVerifying(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identity: selectedIdentity,
          pairingSecret: trimmedSecret,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Pairing verification failed');
        setIsVerifying(false);
        return;
      }

      onComplete(selectedIdentity, trimmedSecret);
    } catch (err: any) {
      setError(err.message || 'Network connection failed to server');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/90 backdrop-blur-md">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 text-neutral-100 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mb-1">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Srisham Setup
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400">
            Private synchronized listening for Saksham &amp; Her
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Identity Selection */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
              1. Who is using this device?
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={selectedIdentity === 'SAKSHAM'}
                onClick={() => {
                  setSelectedIdentity('SAKSHAM');
                  setError(null);
                }}
                className={`py-4 px-3 rounded-2xl border text-center transition-all duration-200 flex flex-col items-center gap-1.5 min-h-[72px] ${
                  selectedIdentity === 'SAKSHAM'
                    ? 'border-emerald-500 bg-emerald-500/15 text-white shadow-lg shadow-emerald-500/10 ring-2 ring-emerald-500/30'
                    : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                <span className="text-sm sm:text-base font-bold">SAKSHAM</span>
                <span className="text-[11px] text-neutral-400">Android / Chrome</span>
              </button>

              <button
                type="button"
                aria-pressed={selectedIdentity === 'HER'}
                onClick={() => {
                  setSelectedIdentity('HER');
                  setError(null);
                }}
                className={`py-4 px-3 rounded-2xl border text-center transition-all duration-200 flex flex-col items-center gap-1.5 min-h-[72px] ${
                  selectedIdentity === 'HER'
                    ? 'border-emerald-500 bg-emerald-500/15 text-white shadow-lg shadow-emerald-500/10 ring-2 ring-emerald-500/30'
                    : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                <span className="text-sm sm:text-base font-bold">HER</span>
                <span className="text-[11px] text-neutral-400">iPhone / iOS Safari</span>
              </button>
            </div>
          </div>

          {/* Pairing Secret */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="pairing-secret-input" className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-neutral-400" />
                <span>2. Shared Pairing Secret (Min 16 chars)</span>
              </label>
            </div>

            <div className="space-y-2">
              <input
                id="pairing-secret-input"
                type="text"
                value={pairingSecret}
                onChange={(e) => {
                  setPairingSecret(e.target.value);
                  setError(null);
                }}
                placeholder="Paste the secret you both share..."
                className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl font-mono text-sm text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
                autoComplete="off"
                spellCheck="false"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseDefaultTestKey}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 bg-emerald-950/40 border border-emerald-800/40 px-2.5 py-1 rounded-lg transition"
                >
                  Fill Default Test Secret
                </button>
                <button
                  type="button"
                  onClick={handleGenerateSecret}
                  className="text-[11px] text-neutral-300 hover:text-white bg-neutral-800 px-2.5 py-1 rounded-lg transition"
                >
                  Generate New Secret
                </button>
              </div>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Both phones must use the exact same secret. It encrypts tokens at rest and authorizes your session.
            </p>
          </div>

          {/* Error Message */}
          {error && (
            <div role="alert" className="p-3 bg-rose-950/50 border border-rose-800/50 rounded-xl text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Enter Button */}
          <button
            type="submit"
            disabled={isVerifying || !selectedIdentity || pairingSecret.trim().length < 16}
            className="w-full py-4 px-6 rounded-2xl bg-emerald-500 text-neutral-950 font-bold text-sm tracking-wide shadow-xl shadow-emerald-500/20 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
          >
            {isVerifying ? (
              <span>Verifying pairing...</span>
            ) : (
              <>
                <span>Enter Private Session</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
