/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : 'Something unexpected happened.';
    // Keep technical JSON error details in console, show friendly copy to user
    const friendly = raw.startsWith('{')
      ? 'We hit a temporary sync hiccup. Please reload to reconnect to your room.'
      : raw;
    return { hasError: true, message: friendly };
  }

  public componentDidCatch(error: unknown): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full bg-[#050506] flex items-center justify-center p-6 text-white/90">
          <div className="liquid-glass-surface max-w-[380px] w-full rounded-[28px] p-6 text-center space-y-4">
            <h2 className="text-[18px] font-semibold">Reconnecting Srisham</h2>
            <p className="text-[13px] text-white/64 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="glass-press w-full py-3 rounded-full text-[13px] font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
