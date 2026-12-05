/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ProviderTrack {
  provider: 'jiosaavn';
  externalId: string;
  trackKey: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  album?: string;
  year?: string;
  audioUrl?: string;
}

export interface ProviderResolvedStream {
  externalId: string;
  audioUrl: string;
  albumArtUrl: string;
  title: string;
  artist: string;
  durationMs: number;
  expiresAt: number;
}

export class ProviderUnavailableError extends Error {
  public readonly code: 'DISABLED' | 'CIRCUIT_OPEN' | 'UPSTREAM_ERROR';
  constructor(message: string, code: 'DISABLED' | 'CIRCUIT_OPEN' | 'UPSTREAM_ERROR') {
    super(message);
    this.name = 'ProviderUnavailableError';
    this.code = code;
  }
}

export interface MusicProvider {
  readonly name: string;
  isEnabled(): boolean;
  search(query: string, limit?: number): Promise<ProviderTrack[]>;
  resolveStream(externalId: string): Promise<ProviderResolvedStream | null>;
}
