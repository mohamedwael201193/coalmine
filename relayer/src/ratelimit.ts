/** Sliding-window limiter, in memory (one relayer instance). */
export class SlidingWindow {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private windowMs: number, private now: () => number = Date.now) {}

  /** true and records the hit if allowed. */
  take(key: string): boolean {
    const t = this.now();
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (arr.length >= this.limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(t);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) this.sweep(t);
    return true;
  }

  /** Give a slot back (a request that was refused before spending gas). */
  refund(key: string): void {
    this.hits.get(key)?.pop();
  }

  /** Hits still allowed in the current window. */
  remaining(key: string): number {
    const t = this.now();
    return Math.max(0, this.limit - (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs).length);
  }

  retryAfterSec(key: string): number {
    const arr = this.hits.get(key) ?? [];
    if (arr.length === 0) return 0;
    return Math.max(1, Math.ceil((arr[0] + this.windowMs - this.now()) / 1000));
  }

  private sweep(t: number) {
    for (const [k, v] of this.hits) if (v.every((x) => t - x >= this.windowMs)) this.hits.delete(k);
  }
}

/** Client IP from X-Forwarded-For, taking the entry `hops` from the right (proxies append, clients can only prepend). */
export function clientIp(xff: string | undefined, socketIp: string | undefined, hops: number): string {
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[Math.max(0, parts.length - hops)];
  }
  return socketIp ?? 'unknown';
}
