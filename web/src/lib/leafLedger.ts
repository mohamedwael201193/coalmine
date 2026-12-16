/**
 * Which one-time Lamport keys this browser has handed out for signing. A leaf must never sign two different
 * payloads (it reveals half of its secrets for every signature), so the site:
 *   - reads the leaves the chain already burned (coalqrc.LeafUsed),
 *   - remembers every leaf it put into a request code (even if the code is never signed, the user might have signed it),
 *   - never offers a remembered leaf for a different payload.
 * Offering the SAME leaf again for the byte-identical payload is safe (the signature is identical), and saves keys
 * when someone asks for the same request twice.
 */
import { SPEND_LEAVES } from '../engine/adapter';

export interface LedgerStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

const KEY = 'coalmine.leaves.v1';
type Book = Record<string, Record<string, string>>;

function read(s: LedgerStore): Book {
  try { return JSON.parse(s.getItem(KEY) ?? '{}') as Book; } catch { return {}; }
}

export function handedOut(s: LedgerStore, scope: string): Record<number, string> {
  const b = read(s)[scope] ?? {};
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [Number(k), v]));
}

/** Picks a leaf for `fingerprint` and records it BEFORE the caller shows anything. Throws when all 63 spend keys are spoken for. */
export function pickLeaf(s: LedgerStore, scope: string, usedOnChain: number[], fingerprint: string): { leaf: number; reused: boolean } {
  const book = read(s);
  const mine = book[scope] ?? {};
  const used = new Set(usedOnChain);
  for (const [k, fp] of Object.entries(mine)) if (fp === fingerprint && !used.has(Number(k))) return { leaf: Number(k), reused: true };
  for (let i = 0; i < SPEND_LEAVES; i++) { // 63: key 63 is reserved for Rotate
    if (used.has(i) || String(i) in mine) continue;
    mine[String(i)] = fingerprint;
    book[scope] = mine;
    s.setItem(KEY, JSON.stringify(book));
    return { leaf: i, reused: false };
  }
  throw new Error('All 63 spend keys of this seal are used up or already handed out by this browser.');
}
