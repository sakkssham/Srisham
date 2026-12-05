/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import { loadServerConfig, safeLog } from '../security/env.js';
import { LocalMediaStore } from './local-media-store.js';
import { SqliteStorage } from './sqlite-storage.js';
import type { MediaStore, Storage } from './types.js';

export * from './types.js';
export { SqliteStorage } from './sqlite-storage.js';
export { LocalMediaStore } from './local-media-store.js';

let storageInstance: Storage | null = null;
let mediaStoreInstance: MediaStore | null = null;

export function getStorage(): Storage {
  if (storageInstance) return storageInstance;
  const cfg = loadServerConfig();

  if (cfg.storageDriver === 'firestore') {
    safeLog(
      'warn',
      'STORAGE_DRIVER=firestore requested, but Firestore is not provisioned in this environment; falling back to SqliteStorage.'
    );
  }

  const dbPath = path.join(cfg.dataDir, 'synctwo.sqlite');
  try {
    storageInstance = new SqliteStorage(dbPath);
  } catch (err) {
    safeLog('warn', 'Primary SQLite path failed; falling back to in-memory database.', {
      error: err instanceof Error ? err.message : 'sqlite open error',
    });
    storageInstance = new SqliteStorage(':memory:');
  }
  return storageInstance;
}

export function getMediaStore(): MediaStore {
  if (mediaStoreInstance) return mediaStoreInstance;
  const cfg = loadServerConfig();
  mediaStoreInstance = new LocalMediaStore(cfg.dataDir);
  return mediaStoreInstance;
}

export function setStorageForTests(storage: Storage, mediaStore?: MediaStore): void {
  storageInstance = storage;
  if (mediaStore) mediaStoreInstance = mediaStore;
}
