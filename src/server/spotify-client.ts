/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserIdentity } from '../lib/session-state.js';
import { decryptSecret, encryptSecret } from './security/crypto.js';
import { loadServerConfig, safeLog } from './security/env.js';
import { getStorage, RoomSpotifyUserRecord, Storage } from './storage/index.js';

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

/**
 * Room-scoped Spotify Web API Connect client using PKCE only (no client secret).
 * Tokens are stored encrypted at rest with AES-256-GCM per (roomId, slot).
 */
export class SpotifyService {
  private rateLimitResetTime = 0;
  private rateLimitSlowMode = false;

  private get storage(): Storage {
    return getStorage();
  }

  public isConfigured(): boolean {
    return Boolean(loadServerConfig().spotifyClientId);
  }

  public getClientId(): string {
    return loadServerConfig().spotifyClientId;
  }

  public isRateLimited(): boolean {
    return Date.now() < this.rateLimitResetTime;
  }

  public getRateLimitSlowMode(): boolean {
    return this.rateLimitSlowMode;
  }

  public clearRateLimitSlowMode(): void {
    if (Date.now() > this.rateLimitResetTime + 15_000) {
      this.rateLimitSlowMode = false;
    }
  }

  public storeTokens(
    roomId: string,
    slot: UserIdentity,
    accessToken: string,
    refreshToken: string | undefined,
    expiresInSeconds: number
  ): void {
    const existing = this.storage.getSpotifyUser(roomId, slot);
    const expiry = Date.now() + Math.max(60, expiresInSeconds - 60) * 1000;
    const record: RoomSpotifyUserRecord = {
      roomId,
      slot,
      accessTokenEncrypted: encryptSecret(accessToken),
      refreshTokenEncrypted: refreshToken
        ? encryptSecret(refreshToken)
        : existing?.refreshTokenEncrypted || null,
      tokenExpiry: expiry,
      displayName: existing?.displayName || null,
      isPremium: existing?.isPremium || false,
      deviceId: existing?.deviceId || null,
      deviceName: existing?.deviceName || null,
      updatedAt: Date.now(),
    };
    this.storage.upsertSpotifyUser(record);
  }

  public updateUserMeta(
    roomId: string,
    slot: UserIdentity,
    patch: Partial<Pick<RoomSpotifyUserRecord, 'displayName' | 'isPremium' | 'deviceId' | 'deviceName'>>
  ): void {
    const existing = this.storage.getSpotifyUser(roomId, slot);
    const record: RoomSpotifyUserRecord = {
      roomId,
      slot,
      accessTokenEncrypted: existing?.accessTokenEncrypted || null,
      refreshTokenEncrypted: existing?.refreshTokenEncrypted || null,
      tokenExpiry: existing?.tokenExpiry || 0,
      displayName: patch.displayName !== undefined ? patch.displayName : existing?.displayName || null,
      isPremium: patch.isPremium !== undefined ? patch.isPremium : existing?.isPremium || false,
      deviceId: patch.deviceId !== undefined ? patch.deviceId : existing?.deviceId || null,
      deviceName: patch.deviceName !== undefined ? patch.deviceName : existing?.deviceName || null,
      updatedAt: Date.now(),
    };
    this.storage.upsertSpotifyUser(record);
  }

  public getRoomUsersPublicStatus(roomId: string) {
    const saksham = this.storage.getSpotifyUser(roomId, 'SAKSHAM');
    const her = this.storage.getSpotifyUser(roomId, 'HER');
    return {
      SAKSHAM: {
        connected: Boolean(saksham?.refreshTokenEncrypted || saksham?.accessTokenEncrypted),
        spotifyConnected: Boolean(saksham?.refreshTokenEncrypted || saksham?.accessTokenEncrypted),
        displayName: saksham?.displayName || undefined,
        spotifyDisplayName: saksham?.displayName || undefined,
        isPremium: saksham?.isPremium || false,
        spotifyIsPremium: saksham?.isPremium || false,
        deviceId: saksham?.deviceId || undefined,
        deviceName: saksham?.deviceName || undefined,
      },
      HER: {
        connected: Boolean(her?.refreshTokenEncrypted || her?.accessTokenEncrypted),
        spotifyConnected: Boolean(her?.refreshTokenEncrypted || her?.accessTokenEncrypted),
        displayName: her?.displayName || undefined,
        spotifyDisplayName: her?.displayName || undefined,
        isPremium: her?.isPremium || false,
        spotifyIsPremium: her?.isPremium || false,
        deviceId: her?.deviceId || undefined,
        deviceName: her?.deviceName || undefined,
      },
    };
  }

  public async getValidAccessToken(roomId: string, slot: UserIdentity): Promise<string | null> {
    const user = this.storage.getSpotifyUser(roomId, slot);
    if (!user) return null;

    const now = Date.now();
    if (user.accessTokenEncrypted && user.tokenExpiry > now) {
      try {
        return decryptSecret(user.accessTokenEncrypted);
      } catch {
        // Fall through to refresh
      }
    }

    if (!user.refreshTokenEncrypted) return null;

    let refreshToken: string;
    try {
      refreshToken = decryptSecret(user.refreshTokenEncrypted);
    } catch {
      return null;
    }

    const clientId = this.getClientId();
    if (!clientId) return null;

    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
      });

      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      if (!res.ok) {
        safeLog('warn', 'Spotify PKCE token refresh failed', { status: res.status, slot });
        if (res.status === 400 || res.status === 401) {
          this.storage.upsertSpotifyUser({
            ...user,
            accessTokenEncrypted: null,
            tokenExpiry: 0,
            updatedAt: Date.now(),
          });
        }
        return null;
      }

      const data = await res.json();
      const newAccessToken: string = data.access_token;
      const newRefreshToken: string = data.refresh_token || refreshToken;
      const expiresIn: number = data.expires_in || 3600;
      this.storeTokens(roomId, slot, newAccessToken, newRefreshToken, expiresIn);
      return newAccessToken;
    } catch (err) {
      safeLog('warn', 'Network error refreshing Spotify token', {
        slot,
        error: err instanceof Error ? err.message : 'network error',
      });
      return null;
    }
  }

  private async spotifyFetch(
    roomId: string,
    slot: UserIdentity,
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

    const token = await this.getValidAccessToken(roomId, slot);
    if (!token) {
      return {
        data: null,
        error: {
          status: 401,
          message: 'Spotify session expired. Please reconnect Spotify.',
          code: 'AUTH_EXPIRED',
        },
        rttMs: 0,
      };
    }

    const tStart = Date.now();
    try {
      const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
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
            message: `Spotify quota limit reached. Slowing sync for ${retryAfter}s.`,
            code: 'RATE_LIMITED',
            retryAfterSeconds: retryAfter,
          },
          rttMs,
        };
      }

      if (res.status === 204) return { data: null, rttMs };

      if (!res.ok) {
        let errBody: any = {};
        try {
          errBody = await res.json();
        } catch {}
        const msg = errBody?.error?.message || res.statusText || 'Spotify request failed';
        let code: SpotifyApiError['code'];
        if (res.status === 404 && endpoint.includes('/player')) {
          code = 'NO_ACTIVE_DEVICE';
        } else if (res.status === 403) {
          code = msg.toLowerCase().includes('premium') ? 'NOT_PREMIUM' : 'FORBIDDEN_USER';
        } else if (res.status === 401) {
          code = 'AUTH_EXPIRED';
        }
        return { data: null, error: { status: res.status, message: msg, code }, rttMs };
      }

      const data = await res.json();
      return { data, rttMs };
    } catch {
      return {
        data: null,
        error: { status: 0, message: 'Network error reaching Spotify API', code: 'UNAVAILABLE' },
        rttMs: Date.now() - tStart,
      };
    }
  }

  public async getProfile(
    roomId: string,
    slot: UserIdentity
  ): Promise<{ displayName: string; isPremium: boolean } | null> {
    const { data, error } = await this.spotifyFetch(roomId, slot, '/me');
    if (error || !data) return null;
    const isPremium = data.product === 'premium';
    const displayName = data.display_name || slot;
    this.updateUserMeta(roomId, slot, { displayName, isPremium });
    return { displayName, isPremium };
  }

  public async getDevices(
    roomId: string,
    slot: UserIdentity
  ): Promise<{ devices: SpotifyDevice[]; error?: SpotifyApiError }> {
    const { data, error } = await this.spotifyFetch(roomId, slot, '/me/player/devices');
    if (error) return { devices: [], error };
    return { devices: data?.devices || [] };
  }

  public async getPlaybackState(
    roomId: string,
    slot: UserIdentity
  ): Promise<{ state: SpotifyPlayerState | null; error?: SpotifyApiError }> {
    const { data, error } = await this.spotifyFetch(roomId, slot, '/me/player');
    if (error) return { state: null, error };
    return { state: data };
  }

  public async play(
    roomId: string,
    slot: UserIdentity,
    options: { spotifyUri?: string; positionMs?: number; deviceId?: string; measuredRttMs?: number } = {}
  ): Promise<{ success: boolean; error?: SpotifyApiError; compensatedPositionMs: number }> {
    const user = this.storage.getSpotifyUser(roomId, slot);
    const targetDeviceId = options.deviceId || user?.deviceId || undefined;
    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : '';
    const rttCompensation = Math.max(0, Math.floor((options.measuredRttMs || 150) / 2));
    const targetPositionMs = (options.positionMs || 0) + rttCompensation;

    const body: Record<string, unknown> = { position_ms: targetPositionMs };
    if (options.spotifyUri) body.uris = [options.spotifyUri];

    const { error } = await this.spotifyFetch(roomId, slot, `/me/player/play${query}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return { success: !error, error, compensatedPositionMs: targetPositionMs };
  }

  public async pause(
    roomId: string,
    slot: UserIdentity,
    deviceId?: string
  ): Promise<{ success: boolean; error?: SpotifyApiError }> {
    const user = this.storage.getSpotifyUser(roomId, slot);
    const targetDeviceId = deviceId || user?.deviceId || undefined;
    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : '';
    const { error } = await this.spotifyFetch(roomId, slot, `/me/player/pause${query}`, {
      method: 'PUT',
    });
    return { success: !error, error };
  }

  public async seek(
    roomId: string,
    slot: UserIdentity,
    positionMs: number,
    deviceId?: string
  ): Promise<{ success: boolean; error?: SpotifyApiError }> {
    const user = this.storage.getSpotifyUser(roomId, slot);
    const targetDeviceId = deviceId || user?.deviceId || undefined;
    const queryParams = new URLSearchParams({
      position_ms: String(Math.max(0, Math.round(positionMs))),
      ...(targetDeviceId ? { device_id: targetDeviceId } : {}),
    });
    const { error } = await this.spotifyFetch(roomId, slot, `/me/player/seek?${queryParams.toString()}`, {
      method: 'PUT',
    });
    return { success: !error, error };
  }

  public async searchTracks(roomId: string, slot: UserIdentity, query: string): Promise<any[]> {
    if (!query.trim()) return [];
    const uriMatch = query.match(/spotify:track:([a-zA-Z0-9]+)/);
    const linkMatch = query.match(/open\.spotify\.com\/track\/([a-zA-Z0-9]+)/);
    const trackId = uriMatch ? uriMatch[1] : linkMatch ? linkMatch[1] : null;
    if (trackId) {
      const { data, error } = await this.spotifyFetch(roomId, slot, `/tracks/${trackId}`);
      if (data && !error) return [data];
    }
    const { data } = await this.spotifyFetch(
      roomId,
      slot,
      `/search?q=${encodeURIComponent(query)}&type=track&limit=10`
    );
    return data?.tracks?.items || [];
  }

  public async resolveTrackByUri(
    roomId: string,
    slot: UserIdentity,
    spotifyUri: string
  ): Promise<{ id: string; title: string; artist: string; durationMs: number; albumArtUrl: string; spotifyUri: string } | null> {
    const match = spotifyUri.match(/spotify:track:([a-zA-Z0-9]+)/);
    if (!match) return null;
    const { data, error } = await this.spotifyFetch(roomId, slot, `/tracks/${match[1]}`);
    if (error || !data) return null;
    return {
      id: data.id,
      title: data.name,
      artist: Array.isArray(data.artists) ? data.artists.map((a: any) => a.name).join(', ') : 'Spotify',
      durationMs: Number(data.duration_ms) || 180000,
      albumArtUrl: data.album?.images?.[0]?.url || '',
      spotifyUri: data.uri || spotifyUri,
    };
  }
}

export const spotifyService = new SpotifyService();
