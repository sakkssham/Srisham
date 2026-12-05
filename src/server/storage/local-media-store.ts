/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import type { MediaStore } from './types.js';

const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_-]{8,96}(\.[a-z0-9]{1,8})?$/;

/**
 * Private local-disk object store under `<DATA_DIR>/media`.
 * Strictly enforces path boundary containment via `path.resolve` + trailing `path.sep`.
 */
export class LocalMediaStore implements MediaStore {
  private readonly baseDir: string;

  constructor(dataDir: string) {
    this.baseDir = path.resolve(dataDir, 'media');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
    }
  }

  private resolveSafePath(mediaId: string): string | null {
    if (!SAFE_MEDIA_ID_RE.test(mediaId)) return null;
    const resolved = path.resolve(this.baseDir, mediaId);
    const boundary = this.baseDir.endsWith(path.sep) ? this.baseDir : `${this.baseDir}${path.sep}`;
    if (!resolved.startsWith(boundary)) return null;
    return resolved;
  }

  public getPath(mediaId: string): string | null {
    return this.resolveSafePath(mediaId);
  }

  public async put(mediaId: string, data: Buffer): Promise<number> {
    const target = this.resolveSafePath(mediaId);
    if (!target) throw new Error('Invalid media identifier');
    const tmp = `${target}.tmp.${Date.now()}`;
    await fsp.writeFile(tmp, data, { mode: 0o600 });
    await fsp.rename(tmp, target);
    return data.byteLength;
  }

  public async exists(mediaId: string): Promise<boolean> {
    const target = this.resolveSafePath(mediaId);
    if (!target) return false;
    try {
      await fsp.access(target, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }

  public async statSize(mediaId: string): Promise<number | null> {
    const target = this.resolveSafePath(mediaId);
    if (!target) return null;
    try {
      const stat = await fsp.stat(target);
      return stat.size;
    } catch {
      return null;
    }
  }

  public async readBuffer(mediaId: string): Promise<Buffer | null> {
    const target = this.resolveSafePath(mediaId);
    if (!target) return null;
    try {
      return await fsp.readFile(target);
    } catch {
      return null;
    }
  }

  public async delete(mediaId: string): Promise<void> {
    const target = this.resolveSafePath(mediaId);
    if (!target) return;
    try {
      await fsp.unlink(target);
    } catch {
      // Ignore already missing files
    }
  }

  public async deleteMany(mediaIds: string[]): Promise<void> {
    await Promise.all(mediaIds.map((id) => this.delete(id)));
  }
}
