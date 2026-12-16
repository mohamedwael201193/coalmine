import { describe, expect, it } from 'vitest';
import { handedOut, pickLeaf, type LedgerStore } from './leafLedger';

const mem = (): LedgerStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

describe('leaf ledger', () => {
  it('never offers a handed-out leaf for a different payload', () => {
    const s = mem();
    expect(pickLeaf(s, 'a', [], 'p1')).toEqual({ leaf: 0, reused: false });
    expect(pickLeaf(s, 'a', [], 'p2')).toEqual({ leaf: 1, reused: false });
    expect(pickLeaf(s, 'a', [], 'p3').leaf).toBe(2);
    expect(handedOut(s, 'a')).toEqual({ 0: 'p1', 1: 'p2', 2: 'p3' });
  });
  it('skips leaves the chain burned, and scopes are separate', () => {
    const s = mem();
    expect(pickLeaf(s, 'a', [0, 1, 2], 'p').leaf).toBe(3);
    expect(pickLeaf(s, 'b', [], 'p').leaf).toBe(0);
  });
  it('the identical payload gets its leaf back, unless that leaf is already burned', () => {
    const s = mem();
    pickLeaf(s, 'a', [], 'p1');
    expect(pickLeaf(s, 'a', [], 'p1')).toEqual({ leaf: 0, reused: true });
    expect(pickLeaf(s, 'a', [0], 'p1')).toEqual({ leaf: 1, reused: false });
  });
  it('runs out after 63 (key 63 is reserved for Rotate)', () => {
    const s = mem();
    for (let i = 0; i < 63; i++) pickLeaf(s, 'a', [], 'p' + i);
    expect(() => pickLeaf(s, 'a', [], 'new')).toThrow(/63/);
  });
});
