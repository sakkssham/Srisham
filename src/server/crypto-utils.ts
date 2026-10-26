/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';

/**
 * Timing-safe string comparison to protect against timing attacks on the pairing secret.
 */
export function timingSafeCompare(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');

  if (bufA.length !== bufB.length) {
    // Keep timing roughly constant even on length mismatch
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Derives a 256-bit encryption key from the pairing secret or server secret using scrypt.
 */
function deriveKey(secret: string): Buffer {
  const salt = Buffer.from('synctwo-pairing-secret-salt-v1', 'utf-8');
  return crypto.scryptSync(secret, salt, 32);
}

/**
 * Encrypts sensitive data (e.g. Spotify refresh tokens) at rest using AES-256-GCM.
 */
export function encryptData(plaintext: string, secretKey: string): string {
  const iv = crypto.randomBytes(12);
  const key = deriveKey(secretKey);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf-8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Return base64 payload: iv:authTag:encrypted
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts data encrypted with AES-256-GCM.
 */
export function decryptData(encryptedPayload: string, secretKey: string): string | null {
  try {
    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) return null;

    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');

    const key = deriveKey(secretKey);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    return decrypted.toString('utf-8');
  } catch (err) {
    console.error('Decryption failed:', err);
    return null;
  }
}
