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
        aria-label="Install app"
        className="surface-control flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium text-white transition active:scale-95 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
        <span>Install app</span>
      </button>

      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65">
          <div className="lg-sheet w-full max-w-sm rounded-[20px] p-6 space-y-4 text-white">
            <div className="flex items-center justify-between pb-1">
              <h3 className="type-subhead text-white">Add to iPhone Home Screen</h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="p-2 text-white/62 hover:text-white rounded-full hover:bg-white/[0.06] transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>
            <div className="space-y-3 text-[13px] text-white/62">
              <div className="flex items-start gap-2.5 p-3.5 rounded-[12px] surface-card">
                <Share2 className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.6} />
                <p>
                  1. Tap Safari’s <strong className="text-white font-medium">Share</strong> button in the bottom navigation bar.
                </p>
              </div>
              <div className="flex items-start gap-2.5 p-3.5 rounded-[12px] surface-card">
                <PlusSquare className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.6} />
                <p>
                  2. Scroll down and tap <strong className="text-white font-medium">Add to Home Screen</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full py-3 rounded-full bg-white text-[#09090B] text-[14px] font-medium transition cursor-pointer active:scale-[0.98]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
