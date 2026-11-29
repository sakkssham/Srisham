/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Download, Share2, PlusSquare, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    // Detect standalone mode
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsInstalled(isStandalone);

    // Detect iOS
    const ua = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua);
    setIsIOS(isIOSDevice);

    const handleBeforePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforePrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforePrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (isIOS) {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        aria-label="Install SyncTwo App"
        className="liquid-glass-pill flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold text-white/90 transition-all duration-200 active:scale-95 shadow-sm cursor-pointer hover:bg-white/15"
      >
        <Download className="w-3.5 h-3.5 text-emerald-300" />
        <span>Install App</span>
      </button>

      {/* iOS Safari Installation Instruction Modal */}
      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-2xl transition-all duration-300">
          <div className="liquid-glass-card w-full max-w-sm rounded-[32px] p-6 shadow-2xl space-y-4 text-neutral-100 relative overflow-hidden">
            <div className="specular-glint" />

            <div className="flex items-center justify-between relative z-10 pb-1">
              <h3 className="text-base font-bold text-white tracking-tight">Add to iPhone Home Screen</h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="p-1.5 text-white/60 hover:text-white rounded-full hover:bg-white/10 transition active:scale-90"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-white/80 relative z-10">
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                <Share2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <p>
                  1. Tap Safari’s <strong className="text-white">Share</strong> button in the bottom navigation bar.
                </p>
              </div>
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                <PlusSquare className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <p>
                  2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full py-3 liquid-glass-pill rounded-2xl border border-white/15 hover:bg-white/15 text-xs font-bold text-white transition-all cursor-pointer active:scale-[0.99] relative z-10"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
