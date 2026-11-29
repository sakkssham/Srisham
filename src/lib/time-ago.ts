/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Format timestamp into human-readable relative duration
 * e.g. "Just now", "2 minutes ago", "4 hours ago", "Yesterday", "3 days ago", "2 weeks ago"
 */
export function formatTimeAgo(timestamp?: number | null, now: number = Date.now()): string {
  if (!timestamp || timestamp <= 0) {
    return 'Never active';
  }

  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffSec < 45) {
    return 'Just now';
  }
  if (diffMin === 1) {
    return '1 minute ago';
  }
  if (diffMin < 60) {
    return `${diffMin} minutes ago`;
  }
  if (diffHours === 1) {
    return '1 hour ago';
  }
  if (diffHours < 24) {
    return `${diffHours} hours ago`;
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return `${diffDays} days ago`;
  }
  if (diffWeeks === 1) {
    return '1 week ago';
  }
  if (diffWeeks < 52) {
    return `${diffWeeks} weeks ago`;
  }

  const months = Math.floor(diffDays / 30);
  if (months === 1) {
    return '1 month ago';
  }
  if (months < 12) {
    return `${months} months ago`;
  }
  return 'Over a year ago';
}

/**
 * Compact version for tight pills/badges
 * e.g. "Active", "2m ago", "4h ago", "3d ago", "2w ago"
 */
export function formatTimeAgoCompact(timestamp?: number | null, isOnline: boolean = false, now: number = Date.now()): string {
  if (isOnline) {
    return 'Active now';
  }
  if (!timestamp || timestamp <= 0) {
    return 'Offline';
  }

  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffSec < 60) {
    return '1m ago';
  }
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }
  if (diffWeeks < 52) {
    return `${diffWeeks}w ago`;
  }
  return 'Offline';
}
