/**
 * The per-tab record of one-time signatures (gno/BUILD_V4.md, "Changes after second review", E; tools/rescue/ledger.go).
 *
 * One record per set of recovery words, kept in sessionStorage: it lives as long as this tab, is never sent anywhere
 * and never holds the words (only a fingerprint of them, the same one the Go tool uses for its file name).
 *
 *   - a leaf never signs two DIFFERENT messages. Asking again for the same message gives the saved bytes back;
 *     a different message for a used leaf is refused;
 *   - a retry (a lost connection, a reload) resends the exact saved bytes, never a new signature;
 *   - the record also remembers which accounts these words were used for, so a second account can be warned about.
 */
import { proofB64 } from '../engine/adapter';
import type { SignGuard } from '../engine/seal';
import { seedFingerprint } from '../engine/lamport';

const KEY = 'coalmine.signed.v1';

export interface SignedRecord { address: string; epoch: number; leaf: number; kind: string; message: string; proofB64: string }
interface WordsBook { addresses: string[]; signed: SignedRecord[] }
export type LedgerStore = Pick<Storage, 'getItem' | 'setItem'>;

const memory = new Map<string, string>();
/** sessionStorage when the browser has it (one tab), else a memory map that dies with the page. */
export function tabStore(): LedgerStore {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage;
  } catch { /* storage may be blocked: fall through */ }
  return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v); } };
}

/** Fingerprint of a seed, the same as tools/rescue fingerprint(): the words themselves are never stored. */
export const wordsFingerprint = (seed: Uint8Array): string => seedFingerprint(seed);

function readAll(s: LedgerStore): Record<string, WordsBook> {
  try {
    const raw = s.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, WordsBook>) : {};
  } catch { return {}; }
}

function writeAll(s: LedgerStore, all: Record<string, WordsBook>): void {
  s.setItem(KEY, JSON.stringify(all));
}

function book(s: LedgerStore, fp: string): WordsBook {
  return readAll(s)[fp] ?? { addresses: [], signed: [] };
}

function saveBook(s: LedgerStore, fp: string, b: WordsBook): void {
  const all = readAll(s);
  all[fp] = b;
  writeAll(s, all);
}

/** The accounts other than `address` that these words were already used for in this tab. */
export function otherAddresses(s: LedgerStore, fp: string, address: string): string[] {
  return book(s, fp).addresses.filter((a) => a !== address);
}

/** Records that these words were used for `address` (called when the keys are built for it). */
export function noteAddress(s: LedgerStore, fp: string, address: string): void {
  const b = book(s, fp);
  if (!b.addresses.includes(address)) { b.addresses.push(address); saveBook(s, fp, b); }
}

/**
 * The guard every signature passes through. It is called with the leaf, the exact message and a function that signs.
 * - the leaf already signed this message: the saved bytes are returned (a retry resends them, nothing is signed twice);
 * - the leaf signed a DIFFERENT message: refused, the key is never used again;
 * - otherwise the record is written first, then the leaf signs and the bytes are saved.
 */
export function signGuard(s: LedgerStore, fp: string, address: string, epoch: number, kind: string): SignGuard {
  return (leaf, message, sign) => {
    const b = book(s, fp);
    const hit = b.signed.find((r) => r.address === address && r.epoch === epoch && r.leaf === leaf);
    if (hit) {
      if (hit.message !== message) {
        throw new Error(`One-time key number ${leaf} was already used in this tab for a different message (${hit.kind}). It is never signed again.`);
      }
      if (hit.proofB64) return Uint8Array.from(atob(hit.proofB64), (c) => c.charCodeAt(0));
    } else {
      b.signed.push({ address, epoch, leaf, kind, message, proofB64: '' });
      saveBook(s, fp, b);
    }
    const proof = sign();
    const rec = b.signed.find((r) => r.address === address && r.epoch === epoch && r.leaf === leaf);
    if (rec) rec.proofB64 = proofB64(proof);
    saveBook(s, fp, b);
    return proof;
  };
}
