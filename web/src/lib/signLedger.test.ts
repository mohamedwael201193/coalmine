import { describe, expect, it } from 'vitest';
import { noteAddress, otherAddresses, signGuard, wordsFingerprint, type LedgerStore } from './signLedger';

function memStore(): LedgerStore & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return { raw, getItem: (k) => raw.get(k) ?? null, setItem: (k, v) => { raw.set(k, v); } };
}

const A = 'g1' + 'a'.repeat(38), B = 'g1' + 'b'.repeat(38);
const seed = new Uint8Array(64).fill(7);

describe('per-tab signing ledger', () => {
  it('signs a leaf once and resends the saved bytes on a retry', () => {
    const s = memStore();
    const fp = wordsFingerprint(seed);
    const g = signGuard(s, fp, A, 0, 'spend');
    let calls = 0;
    const sign = () => { calls++; return Uint8Array.of(1, 2, 3); };
    const first = g(5, 'msg one', sign);
    const again = g(5, 'msg one', sign);
    expect(calls).toBe(1);
    expect(Array.from(again)).toEqual(Array.from(first));
  });

  it('refuses a used leaf for a different message, and never signs it', () => {
    const s = memStore();
    const g = signGuard(s, wordsFingerprint(seed), A, 0, 'spend');
    g(5, 'msg one', () => Uint8Array.of(9));
    let calls = 0;
    expect(() => g(5, 'msg two', () => { calls++; return Uint8Array.of(8); })).toThrow(/different message/);
    expect(calls).toBe(0);
  });

  it('keeps leaves apart per account and per epoch', () => {
    const s = memStore();
    const fp = wordsFingerprint(seed);
    signGuard(s, fp, A, 0, 'spend')(5, 'x', () => Uint8Array.of(1));
    expect(() => signGuard(s, fp, B, 0, 'spend')(5, 'y', () => Uint8Array.of(2))).not.toThrow();
    expect(() => signGuard(s, fp, A, 1, 'spend')(5, 'z', () => Uint8Array.of(3))).not.toThrow();
  });

  it('remembers which accounts the same words were used for', () => {
    const s = memStore();
    const fp = wordsFingerprint(seed);
    expect(otherAddresses(s, fp, A)).toEqual([]);
    noteAddress(s, fp, A);
    noteAddress(s, fp, A);
    expect(otherAddresses(s, fp, A)).toEqual([]);
    expect(otherAddresses(s, fp, B)).toEqual([A]);
    expect(otherAddresses(s, wordsFingerprint(new Uint8Array(64).fill(8)), B)).toEqual([]);
  });

  it('stores no words: only a fingerprint and the signed bytes', () => {
    const s = memStore();
    noteAddress(s, wordsFingerprint(seed), A);
    signGuard(s, wordsFingerprint(seed), A, 0, 'spend')(1, 'm', () => Uint8Array.of(4));
    const text = [...s.raw.values()].join('');
    expect(text).not.toMatch(/abandon/);
    expect(text).toContain('proofB64');
  });
});
