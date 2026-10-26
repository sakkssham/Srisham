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

export interface StoredUserData {
  identity: UserIdentity;
  deviceId?: string;
  deviceName?: string;
  spotifyAccessToken?: string;
  spotifyRefreshTokenEncrypted?: string;
  spotifyTokenExpiry?: number;
  spotifyDisplayName?: string;
  spotifyIsPremium?: boolean;
  battery?: DeviceBatteryInfo;
}

export interface AppStoreData {
  pairingSecret: string; // The configured 16+ char secret
  sessionState: SessionState;
  users: {
    SAKSHAM: StoredUserData;
    HER: StoredUserData;
  };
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
        return {
          pairingSecret: parsed.pairingSecret || DEFAULT_SECRET,
          sessionState: state,
          users: {
            SAKSHAM: parsed.users?.SAKSHAM || { identity: 'SAKSHAM' },
            HER: parsed.users?.HER || { identity: 'HER' },
          },
        };
      }
    } catch (e) {
      console.warn('Could not read existing store file, initializing defaults:', e);
    }

    return {
      pairingSecret: DEFAULT_SECRET,
      sessionState: INITIAL_SESSION_STATE,
      users: {
        SAKSHAM: { identity: 'SAKSHAM' },
        HER: { identity: 'HER' },
      },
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
}

export const appStorage = new AppStorage();
