/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

interface WindowBucket {
  timestamps: number[];
  lockoutUntil: number;
  consecutiveFailures: number;
}

/**
 * Bounded in-memory sliding-window rate limiter with optional exponential lockout.
 * Periodically prunes stale entries to prevent unbounded memory growth.
 */
export class RateLimiter {
  private buckets = new Map<string, WindowBucket>();
  private readonly maxEntries: number;
  private lastPruneAt = Date.now();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly useExponentialLockout = false,
    maxEntries = 2000
  ) {
    this.maxEntries = maxEntries;
  }

  private prune(now: number): void {
    if (now - this.lastPruneAt < 60_000 && this.buckets.size < this.maxEntries) return;
    this.lastPruneAt = now;
    for (const [key, bucket] of this.buckets.entries()) {
      const recent = bucket.timestamps.filter((t) => now - t < this.windowMs);
      if (recent.length === 0 && bucket.lockoutUntil <= now) {
        this.buckets.delete(key);
      } else {
        bucket.timestamps = recent;
      }
    }
    // Hard cap oldest keys if flooded
    if (this.buckets.size > this.maxEntries) {
      const excess = this.buckets.size - this.maxEntries;
      let removed = 0;
      for (const key of this.buckets.keys()) {
        this.buckets.delete(key);
        removed++;
        if (removed >= excess) break;
      }
    }
  }

  public check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    this.prune(now);
    const bucket = this.buckets.get(key);
    if (!bucket) return { allowed: true, retryAfterSec: 0 };

    if (bucket.lockoutUntil > now) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.lockoutUntil - now) / 1000)),
      };
    }

    bucket.timestamps = bucket.timestamps.filter((t) => now - t < this.windowMs);
    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0];
      const retryMs = Math.max(1000, this.windowMs - (now - oldest));
      return { allowed: false, retryAfterSec: Math.ceil(retryMs / 1000) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  public consume(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const status = this.check(key, now);
    if (!status.allowed) return status;

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [], lockoutUntil: 0, consecutiveFailures: 0 };
      this.buckets.set(key, bucket);
    }
    bucket.timestamps.push(now);
    return { allowed: true, retryAfterSec: 0 };
  }

  /**
   * Used for auth/join failures: after maxRequests failures within windowMs, applies exponential lockout.
   */
  public recordFailure(key: string, now = Date.now()): { locked: boolean; retryAfterSec: number } {
    this.prune(now);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [], lockoutUntil: 0, consecutiveFailures: 0 };
      this.buckets.set(key, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < this.windowMs);
    bucket.timestamps.push(now);
    bucket.consecutiveFailures++;

    if (this.useExponentialLockout && bucket.timestamps.length >= this.maxRequests) {
      const exponent = Math.min(5, Math.max(0, bucket.consecutiveFailures - this.maxRequests));
      const lockoutMs = Math.min(15 * 60 * 1000, 30_000 * Math.pow(2, exponent));
      bucket.lockoutUntil = now + lockoutMs;
      return { locked: true, retryAfterSec: Math.ceil(lockoutMs / 1000) };
    }
    return { locked: false, retryAfterSec: 0 };
  }

  public recordSuccess(key: string): void {
    this.buckets.delete(key);
  }

  public reset(): void {
    this.buckets.clear();
  }
}

export const roomJoinLimiter = new RateLimiter(5, 60_000, true);
export const roomCreateLimiter = new RateLimiter(10, 10 * 60_000, false);
export const searchRateLimiter = new RateLimiter(30, 60_000, false);
export const uploadRateLimiter = new RateLimiter(12, 10 * 60_000, false);
export const apiWriteLimiter = new RateLimiter(120, 60_000, false);
export const wsClientLimiter = new RateLimiter(120, 10_000, false);
export const wsRoomLimiter = new RateLimiter(240, 10_000, false);
