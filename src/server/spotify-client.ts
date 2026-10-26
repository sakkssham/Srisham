/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserIdentity } from '../lib/session-state.js';
import { appStorage } from './storage.js';

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  volume_percent: number | null;
}

export interface SpotifyPlayerState {
  is_playing: boolean;
  progress_ms: number;
  item: {
    id: string;
    name: string;
    artists: { name: string }[];
    duration_ms: number;
    uri: string;
    album?: {
      images: { url: string; height: number; width: number }[];
    };
    is_playable?: boolean;
  } | null;
  device?: SpotifyDevice;
}

export interface SpotifyApiError {
  status: number;
  message: string;
  code?: 'NO_ACTIVE_DEVICE' | 'NOT_PREMIUM' | 'FORBIDDEN_USER' | 'RATE_LIMITED' | 'AUTH_EXPIRED' | 'UNAVAILABLE';
  retryAfterSeconds?: number;
}

export class SpotifyService {
  private clientId: string;
  private clientSecret?: string;
  private rateLimitResetTime: number = 0;
  private rateLimitSlowMode: boolean = false;

  constructor() {
    this.clientId = process.env.SPOTIFY_CLIENT_ID || '';
    this.clientSecret = process.env.SPOTIFY_CLIENT_SECRET || '';
  }

  public isConfigured(): boolean {
    return Boolean(this.clientId);
  }

  public getClientId(): string {
    return this.clientId;
  }

  public setCredentials(clientId: string, clientSecret?: string): void {
    this.clientId = clientId.trim();
    if (clientSecret !== undefined) {
      this.clientSecret = clientSecret.trim();
    }
  }

  public isRateLimited(): boolean {
    return Date.now() < this.rateLimitResetTime;
  }

  public getRateLimitSlowMode(): boolean {
    return this.rateLimitSlowMode;
  }

  public clearRateLimitSlowMode(): void {
    if (Date.now() > this.rateLimitResetTime + 15000) {
      this.rateLimitSlowMode = false;
    }
  }

  /**
   * Refreshes access token for the given identity if expired or expiring soon.
   */
  public async getValidAccessToken(identity: UserIdentity): Promise<string | null> {
    const user = appStorage.getUser(identity);
    const now = Date.now();

    if (user.spotifyAccessToken && user.spotifyTokenExpiry && user.spotifyTokenExpiry > now) {
      return user.spotifyAccessToken;
    }

    const refreshToken = appStorage.getDecryptedRefreshToken(identity);
    if (!refreshToken) {
      return null;
    }

    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: this.clientId,
      });

      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };

      if (this.clientSecret) {
        const basicAuth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
        headers['Authorization'] = `Basic ${basicAuth}`;
      }

      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers,
        body: body.toString(),
      });

      if (!res.ok) {
        const text = await res.text();
        console.error(`Token refresh failed for ${identity} [${res.status}]:`, text);
        if (res.status === 400 || res.status === 401) {
          // Token invalid or revoked - mark auth as expired
          appStorage.updateUser(identity, { spotifyAccessToken: undefined, spotifyTokenExpiry: 0 });
        }
        return null;
      }

      const data = await res.json();
      const newAccessToken = data.access_token;
      const newRefreshToken = data.refresh_token || refreshToken;
      const expiresIn = data.expires_in || 3600;

      appStorage.storeSpotifyTokens(identity, newAccessToken, newRefreshToken, expiresIn);
      return newAccessToken;
    } catch (err) {
      console.error(`Network error refreshing token for ${identity}:`, err);
      return null;
    }
  }

  /**
   * Generic authenticated Spotify API fetcher with rate limit and error translation.
   */
  private async spotifyFetch(
    identity: UserIdentity,
    endpoint: string,
    options: RequestInit = {}
  ): Promise<{ data: any; error?: SpotifyApiError; rttMs: number }> {
    if (this.isRateLimited()) {
      const waitSec = Math.ceil((this.rateLimitResetTime - Date.now()) / 1000);
      return {
        data: null,
        error: {
          status: 429,
          message: `Spotify rate limited. Waiting ${waitSec}s.`,
          code: 'RATE_LIMITED',
          retryAfterSeconds: waitSec,
        },
        rttMs: 0,
      };
    }

    const token = await this.getValidAccessToken(identity);
    if (!token) {
      return {
        data: null,
        error: {
          status: 401,
          message: `${identity} Spotify session expired. Please tap 'Reconnect Spotify'.`,
          code: 'AUTH_EXPIRED',
        },
        rttMs: 0,
      };
    }

    const tStart = Date.now();
    try {
      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      };

      const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        ...options,
        headers,
      });

      const rttMs = Date.now() - tStart;

      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '5', 10);
        this.rateLimitResetTime = Date.now() + retryAfter * 1000;
        this.rateLimitSlowMode = true;
        return {
          data: null,
          error: {
            status: 429,
            message: `Spotify quota limit hit. Slowing sync for ${retryAfter}s.`,
            code: 'RATE_LIMITED',
            retryAfterSeconds: retryAfter,
          },
          rttMs,
        };
      }

      if (res.status === 204) {
        return { data: null, rttMs };
      }

      if (!res.ok) {
        let errBody: any = {};
        try {
          errBody = await res.json();
        } catch {
          // Empty or non-JSON
        }

        const msg = errBody?.error?.message || res.statusText;
        let code: SpotifyApiError['code'] = undefined;

        if (res.status === 404 && endpoint.includes('/player')) {
          code = 'NO_ACTIVE_DEVICE';
        } else if (res.status === 403) {
          if (msg.toLowerCase().includes('premium')) {
            code = 'NOT_PREMIUM';
          } else {
            code = 'FORBIDDEN_USER';
          }
        } else if (res.status === 401) {
          code = 'AUTH_EXPIRED';
        }

        return {
          data: null,
          error: {
            status: res.status,
            message: msg,
            code,
          },
          rttMs,
        };
      }

      const data = await res.json();
      return { data, rttMs };
    } catch (err: any) {
      const rttMs = Date.now() - tStart;
      return {
        data: null,
        error: {
          status: 0,
          message: err.message || 'Network error reaching Spotify API',
        },
        rttMs,
      };
    }
  }

  /**
   * Retrieves user's profile to verify Premium status and display name.
   */
  public async getProfile(identity: UserIdentity): Promise<{ displayName: string; isPremium: boolean } | null> {
    const { data, error } = await this.spotifyFetch(identity, '/me');
    if (error || !data) return null;

    const isPremium = data.product === 'premium';
    const displayName = data.display_name || identity;
    appStorage.updateUser(identity, {
      spotifyDisplayName: displayName,
      spotifyIsPremium: isPremium,
    });
    return { displayName, isPremium };
  }

  /**
   * Gets list of Spotify Connect devices for identity.
   */
  public async getDevices(identity: UserIdentity): Promise<{ devices: SpotifyDevice[]; error?: SpotifyApiError }> {
    const { data, error } = await this.spotifyFetch(identity, '/me/player/devices');
    if (error) return { devices: [], error };
    return { devices: data?.devices || [] };
  }

  /**
   * Gets current playback state for identity.
   */
  public async getPlaybackState(identity: UserIdentity): Promise<{ state: SpotifyPlayerState | null; error?: SpotifyApiError }> {
    const { data, error } = await this.spotifyFetch(identity, '/me/player');
    if (error) return { state: null, error };
    return { state: data };
  }

  /**
   * Starts playback on a user's device with latency compensation.
   */
  public async play(
    identity: UserIdentity,
    options: {
      spotifyUri?: string;
      positionMs?: number;
      deviceId?: string;
      measuredRttMs?: number;
    } = {}
  ): Promise<{ success: boolean; error?: SpotifyApiError; compensatedPositionMs: number }> {
    const user = appStorage.getUser(identity);
    const targetDeviceId = options.deviceId || user.deviceId;

    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : '';

    // Compensate for API latency: add half of the measured round-trip time to position_ms
    const rttCompensation = Math.max(0, Math.floor((options.measuredRttMs || 150) / 2));
    const targetPositionMs = (options.positionMs || 0) + rttCompensation;

    const body: any = {
      position_ms: targetPositionMs,
    };
    if (options.spotifyUri) {
      body.uris = [options.spotifyUri];
    }

    const { error, rttMs } = await this.spotifyFetch(identity, `/me/player/play${query}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });

    if (error) {
      return { success: false, error, compensatedPositionMs: targetPositionMs };
    }
    return { success: true, compensatedPositionMs: targetPositionMs };
  }

  /**
   * Pauses playback on target device.
   */
  public async pause(identity: UserIdentity, deviceId?: string): Promise<{ success: boolean; error?: SpotifyApiError }> {
    const user = appStorage.getUser(identity);
    const targetDeviceId = deviceId || user.deviceId;
    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : '';

    const { error } = await this.spotifyFetch(identity, `/me/player/pause${query}`, {
      method: 'PUT',
    });
    return { success: !error, error };
  }

  /**
   * Seeks to a specific position in milliseconds.
   */
  public async seek(identity: UserIdentity, positionMs: number, deviceId?: string): Promise<{ success: boolean; error?: SpotifyApiError }> {
    const user = appStorage.getUser(identity);
    const targetDeviceId = deviceId || user.deviceId;
    const queryParams = new URLSearchParams({
      position_ms: positionMs.toString(),
      ...(targetDeviceId ? { device_id: targetDeviceId } : {}),
    });

    const { error } = await this.spotifyFetch(identity, `/me/player/seek?${queryParams.toString()}`, {
      method: 'PUT',
    });
    return { success: !error, error };
  }

  /**
   * Searches for tracks in Spotify Development Mode (limited to 10 results).
   */
  public async searchTracks(identity: UserIdentity, query: string): Promise<any[]> {
    if (!query.trim()) return [];

    // Check if query is a Spotify track link or URI:
    // e.g. https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT or spotify:track:4cOdK2wGLETKBW3PvgPWqT
    const uriMatch = query.match(/spotify:track:([a-zA-Z0-9]+)/);
    const linkMatch = query.match(/open\.spotify\.com\/track\/([a-zA-Z0-9]+)/);
    const trackId = uriMatch ? uriMatch[1] : linkMatch ? linkMatch[1] : null;

    if (trackId) {
      const { data, error } = await this.spotifyFetch(identity, `/tracks/${trackId}`);
      if (data && !error) {
        return [data];
      }
    }

    const encoded = encodeURIComponent(query);
    const { data } = await this.spotifyFetch(identity, `/search?q=${encoded}&type=track&limit=10`);
    return data?.tracks?.items || [];
  }
}

export const spotifyService = new SpotifyService();
