import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreWithin, type WalletSession } from '../chain/adena';

const S: WalletSession = { address: 'g1restoredaddressexample0000000000000000', chainId: 'onyx-1' };

// The page shows "Checking your wallet" only while the restore is pending, so it must always settle.
describe('restoreWithin', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('returns the saved session when Adena answers in time', async () => {
    const p = restoreWithin(Promise.resolve(S), 3000);
    await expect(p).resolves.toEqual(S);
  });

  it('returns null when there is no saved session', async () => {
    await expect(restoreWithin(Promise.resolve(null), 3000)).resolves.toBeNull();
  });

  it('returns null when the wallet fails', async () => {
    await expect(restoreWithin(Promise.reject(new Error('no adena')), 3000)).resolves.toBeNull();
  });

  it('gives up after the bound when the wallet never answers', async () => {
    const never = new Promise<WalletSession | null>(() => undefined);
    const p = restoreWithin(never, 3000);
    let settled = false;
    void p.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toBeNull();
  });
});
