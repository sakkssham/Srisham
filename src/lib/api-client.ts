/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// In-memory session token fallback (never stored in localStorage or sessionStorage).
// Primary session persistence across reloads uses the server's HttpOnly cookie.
let inMemorySessionToken: string | null = null;

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
}

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('X-SyncTwo-CSRF', '1');
  if (inMemorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
}

export async function apiJson<T = any>(
  input: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T; error?: string }> {
  const headers = new Headers(init.headers || {});
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await apiFetch(input, { ...init, headers });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  const error = !res.ok
    ? typeof data?.error === 'string'
      ? data.error
      : `Request failed (${res.status})`
    : undefined;
  return { ok: res.ok, status: res.status, data, error };
}
