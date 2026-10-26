/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function dec2hex(dec: number): string {
  return ('0' + dec.toString(16)).substr(-2);
}

export function generateRandomString(length: number = 48): string {
  const array = new Uint8Array(length);
  window.crypto.getRandomValues(array);
  return Array.from(array, dec2hex).join('');
}

function base64UrlEncode(str: ArrayBuffer): string {
  return btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(str))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(digest);
}
