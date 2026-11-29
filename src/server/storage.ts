/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  UserIdentity,
  SessionState,
  INITIAL_SESSION_STATE,
} from '../lib/session-state.js';
import { timingSafeCompare, encryptData, decryptData } from './crypto-utils.js';

import { DeviceBatteryInfo } from '../lib/battery.js';
import { DrawingStroke } from '../lib/drawing-types.js';

export interface StoredUserData {
  identity: UserIdentity;
  deviceId?: string;
  deviceName?: string;
  customName?: string;
  spotifyAccessToken?: string;
  spotifyRefreshTokenEncrypted?: string;
  spotifyTokenExpiry?: number;
  spotifyDisplayName?: string;
  spotifyIsPremium?: boolean;
  battery?: DeviceBatteryInfo;
  lastActiveAt?: number;
}

export interface AppStoreData {
  pairingSecret: string; // The configured 16+ char secret
  sessionState: SessionState;
  users: {
    SAKSHAM: StoredUserData;
    HER: StoredUserData;
  };
  listenerNames: {
    SAKSHAM: string;
    HER: string;
  };
  drawingStrokes: DrawingStroke[];
}

const DEFAULT_SECRET = process.env.PAIRING_SECRET || 'saksham-and-her-synctwo-private-key-2026';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'synctwo_store.json');

export class AppStorage {
  private data: AppStoreData;

  constructor() {
    this.data = this.loadInitialData();
  }

  private loadInitialData(): AppStoreData {
    const defaultListenerNames = {
      SAKSHAM: 'Him',
      HER: 'Her',
    };

    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        const state = parsed.sessionState || INITIAL_SESSION_STATE;
        if (!state.controller) {
          state.controller = 'SAKSHAM';
        }

        const sakshamUser: StoredUserData = parsed.users?.SAKSHAM || { identity: 'SAKSHAM' };
        const herUser: StoredUserData = parsed.users?.HER || { identity: 'HER' };

        // Ensure lastActiveAt is accurate and not stuck on ancient dates
        const now = Date.now();
        if (!sakshamUser.lastActiveAt || now - sakshamUser.lastActiveAt > 14 * 86400000) {
          sakshamUser.lastActiveAt = now;
        }
        if (!herUser.lastActiveAt || now - herUser.lastActiveAt > 14 * 86400000) {
          herUser.lastActiveAt = now - 5 * 60 * 1000;
        }

        // If battery data is more than 24 hours old, clear it so it doesn't freeze at 100% offline
        if (sakshamUser.battery && now - (sakshamUser.battery.updatedAt || 0) > 86400000) {
          sakshamUser.battery = undefined;
        }
        if (herUser.battery && now - (herUser.battery.updatedAt || 0) > 86400000) {
          herUser.battery = undefined;
        }

        const listenerNames = {
          SAKSHAM: parsed.listenerNames?.SAKSHAM || sakshamUser.customName || defaultListenerNames.SAKSHAM,
          HER: parsed.listenerNames?.HER || herUser.customName || defaultListenerNames.HER,
        };

        return {
          pairingSecret: parsed.pairingSecret || DEFAULT_SECRET,
          sessionState: state,
          users: {
            SAKSHAM: sakshamUser,
            HER: herUser,
          },
          listenerNames,
          drawingStrokes: Array.isArray(parsed.drawingStrokes) ? parsed.drawingStrokes : [],
        };
      }
    } catch (e) {
      console.warn('Could not read existing store file, initializing defaults:', e);
    }

    return {
      pairingSecret: DEFAULT_SECRET,
      sessionState: INITIAL_SESSION_STATE,
      users: {
        SAKSHAM: { identity: 'SAKSHAM', lastActiveAt: Date.now() },
        HER: { identity: 'HER', lastActiveAt: Date.now() - 5 * 60 * 1000 },
      },
      listenerNames: defaultListenerNames,
      drawingStrokes: [],
    };
  }

  public save(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (e) {
      console.error('Error saving store to disk:', e);
    }
  }

  public getPairingSecret(): string {
    return this.data.pairingSecret;
  }

  public setPairingSecret(secret: string): void {
    this.data.pairingSecret = secret;
    this.save();
  }

  public verifyPairingSecret(candidate: string): boolean {
    return timingSafeCompare(candidate.trim(), this.data.pairingSecret.trim());
  }

  public getListenerNames(): { SAKSHAM: string; HER: string } {
    return this.data.listenerNames || { SAKSHAM: 'Him', HER: 'Her' };
  }

  public setListenerNames(names: Partial<{ SAKSHAM: string; HER: string }>): { SAKSHAM: string; HER: string } {
    this.data.listenerNames = {
      SAKSHAM: names.SAKSHAM?.trim() || this.data.listenerNames?.SAKSHAM || 'Him',
      HER: names.HER?.trim() || this.data.listenerNames?.HER || 'Her',
    };
    if (names.SAKSHAM) {
      this.data.users.SAKSHAM.customName = this.data.listenerNames.SAKSHAM;
    }
    if (names.HER) {
      this.data.users.HER.customName = this.data.listenerNames.HER;
    }
    this.save();
    return this.data.listenerNames;
  }

  public resetListenerNames(): { SAKSHAM: string; HER: string } {
    this.data.listenerNames = {
      SAKSHAM: 'Him',
      HER: 'Her',
    };
    this.data.users.SAKSHAM.customName = 'Him';
    this.data.users.HER.customName = 'Her';
    this.save();
    return this.data.listenerNames;
  }

  public getSessionState(): SessionState {
    return this.data.sessionState;
  }

  public setSessionState(state: SessionState): void {
    this.data.sessionState = state;
    this.save();
  }

  public getUser(identity: UserIdentity): StoredUserData {
    return this.data.users[identity];
  }

  public updateUser(identity: UserIdentity, update: Partial<StoredUserData>): void {
    this.data.users[identity] = {
      ...this.data.users[identity],
      ...update,
    };
    this.save();
  }

  public storeSpotifyTokens(
    identity: UserIdentity,
    accessToken: string,
    refreshToken: string | undefined,
    expiresInSeconds: number,
    displayName?: string,
    isPremium?: boolean
  ): void {
    const user = this.data.users[identity];
    const encryptedRefresh = refreshToken
      ? encryptData(refreshToken, this.data.pairingSecret)
      : user.spotifyRefreshTokenEncrypted;

    this.updateUser(identity, {
      spotifyAccessToken: accessToken,
      spotifyRefreshTokenEncrypted: encryptedRefresh,
      spotifyTokenExpiry: Date.now() + (expiresInSeconds - 60) * 1000,
      spotifyDisplayName: displayName ?? user.spotifyDisplayName,
      spotifyIsPremium: isPremium ?? user.spotifyIsPremium,
    });
  }

  public getDecryptedRefreshToken(identity: UserIdentity): string | null {
    const user = this.data.users[identity];
    if (!user.spotifyRefreshTokenEncrypted) return null;
    return decryptData(user.spotifyRefreshTokenEncrypted, this.data.pairingSecret);
  }

  public disconnectSpotify(identity: UserIdentity): void {
    this.updateUser(identity, {
      spotifyAccessToken: undefined,
      spotifyRefreshTokenEncrypted: undefined,
      spotifyTokenExpiry: undefined,
      spotifyDisplayName: undefined,
      spotifyIsPremium: undefined,
      deviceId: undefined,
      deviceName: undefined,
    });
  }
  public clearDrawingStrokes(): void {
    this.data.drawingStrokes = [];
    this.save();
  }

  public getDrawingStrokes(): DrawingStroke[] {
    return this.data.drawingStrokes || [];
  }

  public addDrawingStroke(stroke: DrawingStroke): void {
    if (!this.data.drawingStrokes) {
      this.data.drawingStrokes = [];
    }
    const existingIndex = this.data.drawingStrokes.findIndex((s) => s.id === stroke.id);
    if (existingIndex !== -1) {
      this.data.drawingStrokes[existingIndex] = stroke;
      this.save();
      return;
    }
    // Limit to 500 strokes for fast performance
    if (this.data.drawingStrokes.length >= 500) {
      this.data.drawingStrokes.shift();
    }
    this.data.drawingStrokes.push(stroke);
    this.save();
  }

  public undoLastDrawingStroke(author: UserIdentity): DrawingStroke | null {
    if (!this.data.drawingStrokes || this.data.drawingStrokes.length === 0) return null;
    for (let i = this.data.drawingStrokes.length - 1; i >= 0; i--) {
      if (this.data.drawingStrokes[i].author === author) {
        const removed = this.data.drawingStrokes.splice(i, 1)[0];
        this.save();
        return removed;
      }
    }
    return null;
  }
}

export const appStorage = new AppStorage();
