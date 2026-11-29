/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { KeyRound, ArrowRight, Disc3 } from 'lucide-react';

interface SetupModalProps {
  onComplete: (identity: UserIdentity, pairingSecret: string) => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({ onComplete }) => {
  const [selectedIdentity, setSelectedIdentity] = useState<UserIdentity | null>(null);
  const [pairingSecret, setPairingSecret] = useState<string>('saksham-and-her-synctwo-private-key-2026');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const handleGenerateSecret = () => {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#050506] overflow-y-auto">
      {/* Soft ambient glass aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 30% 25%, rgba(216, 167, 167, 0.16) 0%, transparent 65%), radial-gradient(55% 45% at 75% 75%, rgba(139, 124, 168, 0.14) 0%, transparent 65%)',
        }}
      />

      <div className="liquid-glass-surface liquid-glass-refract w-full max-w-[440px] rounded-[32px] p-6 sm:p-8 space-y-6 text-white/94 relative overflow-hidden page-transition-in">
        {/* Header */}
        <div className="text-center space-y-2 relative z-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full liquid-glass-inner mb-1">
            <Disc3 className="w-6 h-6 stroke-[1.6]" style={{ color: 'var(--accent)' }} />
          </div>
          <h1 className="type-display text-[30px] leading-tight">Srisham</h1>
          <p className="type-caption">
            Private synchronized listening for Saksham &amp; Her
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 relative z-10">
          {/* Identity Selection */}
          <div className="space-y-2.5">
            <label className="type-micro block">1. Who is using this device?</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={selectedIdentity === 'SAKSHAM'}
                onClick={() => {
                  setSelectedIdentity('SAKSHAM');
                  setError(null);
                }}
                className="liquid-glass-inner glass-press py-4 px-3 rounded-[22px] text-center flex flex-col items-center gap-1 min-h-[76px] cursor-pointer"
                style={{
                  background:
                    selectedIdentity === 'SAKSHAM'
                      ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 80%, rgba(255,255,255,0.16)) 0%, color-mix(in srgb, var(--accent-soft) 38%, rgba(255,255,255,0.05)) 100%)'
                      : undefined,
                }}
              >
                <span className="text-[14px] font-semibold tracking-wide text-white/94">SAKSHAM</span>
                <span className="text-[11px] text-white/54">Android / Chrome</span>
              </button>

              <button
                type="button"
                aria-pressed={selectedIdentity === 'HER'}
                onClick={() => {
                  setSelectedIdentity('HER');
                  setError(null);
                }}
                className="liquid-glass-inner glass-press py-4 px-3 rounded-[22px] text-center flex flex-col items-center gap-1 min-h-[76px] cursor-pointer"
                style={{
                  background:
                    selectedIdentity === 'HER'
                      ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 80%, rgba(255,255,255,0.16)) 0%, color-mix(in srgb, var(--accent-soft) 38%, rgba(255,255,255,0.05)) 100%)'
                      : undefined,
                }}
              >
                <span className="text-[14px] font-semibold tracking-wide text-white/94">HER</span>
                <span className="text-[11px] text-white/54">iPhone / iOS Safari</span>
              </button>
            </div>
          </div>

          {/* Pairing Secret */}
          <div className="space-y-2.5">
            <label
              htmlFor="pairing-secret-input"
              className="type-micro flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-white/50" />
              <span>2. Shared Pairing Secret (Min 16 chars)</span>
            </label>

            <div className="space-y-2.5">
              <input
                id="pairing-secret-input"
                type="text"
                value={pairingSecret}
                onChange={(e) => {
                  setPairingSecret(e.target.value);
                  setError(null);
                }}
                placeholder="Paste the secret you both share..."
                className="liquid-glass-inner w-full px-4 py-3 min-h-[44px] rounded-[18px] font-mono text-[13px] text-white/94 placeholder:text-white/38 transition"
                autoComplete="off"
                spellCheck="false"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseDefaultTestKey}
                  className="liquid-glass-inner glass-press text-[11px] font-medium px-3.5 py-2 rounded-full cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Fill Default Test Secret
                </button>
                <button
                  type="button"
                  onClick={handleGenerateSecret}
                  className="liquid-glass-inner glass-press text-[11px] font-medium text-white/75 hover:text-white/95 px-3.5 py-2 rounded-full cursor-pointer"
                >
                  Generate New Secret
                </button>
              </div>
            </div>
            <p className="text-[11px] text-white/48 leading-relaxed">
              Both phones must use the exact same secret to authorize your private listening session.
            </p>
          </div>

          {error && (
            <div role="alert" className="px-4 py-3 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || !selectedIdentity || pairingSecret.trim().length < 16}
            className="glass-press w-full py-3.5 px-6 min-h-[48px] rounded-full font-medium text-[14px] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background:
                'linear-gradient(145deg, color-mix(in srgb, var(--accent) 92%, #ffffff) 0%, var(--accent) 100%)',
              color: 'var(--accent-ink)',
              boxShadow: '0 10px 28px -6px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
            }}
          >
            {isVerifying ? (
              <span>Verifying pairing...</span>
            ) : (
              <>
                <span>Enter Private Session</span>
                <ArrowRight className="w-4 h-4 stroke-[2]" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
