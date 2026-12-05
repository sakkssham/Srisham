/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import dns from 'dns/promises';
import net from 'net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::1',
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  // Strip brackets for IPv6 literals
  const clean = normalized.startsWith('[') && normalized.endsWith(']')
    ? normalized.slice(1, -1)
    : normalized;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (clean.startsWith('::ffff:')) {
    const v4 = clean.slice(7);
    if (net.isIPv4(v4)) return isPrivateOrReservedIp(v4);
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map((p) => parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast + reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    // Unique local (fc00::/7 -> fc.. or fd..)
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    // Link-local (fe80::/10 -> fe8., fe9., fea., feb.)
    if (/^fe[89ab]/i.test(clean)) return true;
    // Multicast (ff00::/8)
    if (clean.startsWith('ff')) return true;
    return false;
  }

  return false;
}

export interface UrlValidationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

/**
 * Synchronous URL safety check: HTTPS only, no credentials, no local/private hosts or raw private IPs.
 */
export function validateExternalMediaUrl(rawUrl: string): UrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL is required' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { valid: false, error: 'URL is too long' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS audio links are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs with embedded credentials are not allowed' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Only standard HTTPS port 443 is allowed' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return { valid: false, error: 'URL hostname is required' };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    return { valid: false, error: 'Private or local network links are not allowed' };
  }

  // Strip IPv6 brackets when checking net.isIP
  const bareHost = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      return { valid: false, error: 'Private or loopback IP addresses are not allowed' };
    }
  } else if (!hostname.includes('.')) {
    return { valid: false, error: 'Public domain name is required' };
  }

  return { valid: true, normalized: parsed.toString() };
}

/**
 * Full async SSRF protection including DNS resolution to block DNS rebinding to private ranges.
 */
export async function validateAndResolveExternalUrl(rawUrl: string): Promise<UrlValidationResult> {
  const basic = validateExternalMediaUrl(rawUrl);
  if (!basic.valid || !basic.normalized) return basic;

  const parsed = new URL(basic.normalized);
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost)) {
    return basic;
  }

  try {
    const records = await dns.lookup(bareHost, { all: true });
    if (!records || records.length === 0) {
      return { valid: false, error: 'Host could not be resolved' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { valid: false, error: 'Target host resolves to a restricted network address' };
      }
    }
    return basic;
  } catch {
    return { valid: false, error: 'Could not verify target host' };
  }
}
