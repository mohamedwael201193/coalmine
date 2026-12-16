/**
 * New public keys for coalkeys (gno/SPEC_KEYS.md): the input parser, the batch text and the payloads a one-time key signs.
 * An entry on chain is `<algo>:<length>:<sha256 hex>:<keccak256 hex>`; only digests go on chain.
 */
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { base64 } from '@scure/base';
import { bytesToHex, hexToBytes } from '../lib/hex';

export const KEYS_REALM = 'coalkeys';
export const MAX_BATCH = 128;
export const MAX_KEY_BYTES = 1_000_000;
const ALGO_RE = /^[a-z0-9-]{1,32}$/;

export interface KeyEntry {
  algo: string;
  length: number;
  sha: string;
  kec: string;
  /** The text that goes on chain for this key. */
  text: string;
}

export interface LineError { line: number; text: string; message: string }
export interface ParseResult { entries: KeyEntry[]; errors: LineError[] }

/** Hex when every character is a hex digit (optionally 0x) and the count is even; otherwise standard or URL-safe base64. */
export function decodeKeyBytes(data: string): Uint8Array {
  const t = data.trim();
  const h = t.replace(/^0x/i, '');
  if (/^[0-9a-fA-F]+$/.test(h) && h.length % 2 === 0) return hexToBytes(h);
  if (/^[0-9a-fA-F]+$/.test(h)) throw new Error('hex needs an even number of digits');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(t)) throw new Error('the key is neither hex nor base64');
  const std = t.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const padded = std + '='.repeat((4 - (std.length % 4)) % 4);
  try { return base64.decode(padded); } catch { throw new Error('the key is not valid base64'); }
}

export function entryText(algo: string, length: number, sha: string, kec: string): string {
  return `${algo}:${length}:${sha}:${kec}`;
}

/** Builds one entry from the algorithm name and the raw key bytes. */
export function makeEntry(algo: string, key: Uint8Array): KeyEntry {
  const a = algo.trim().toLowerCase();
  if (!ALGO_RE.test(a)) throw new Error('the algorithm name is 1 to 32 characters: a to z, 0 to 9 and -');
  if (key.length < 1) throw new Error('the key is empty');
  if (key.length > MAX_KEY_BYTES) throw new Error(`the key is longer than ${MAX_KEY_BYTES.toLocaleString('en-US')} bytes`);
  const sha = bytesToHex(sha256(key)), kec = bytesToHex(keccak_256(key));
  return { algo: a, length: key.length, sha, kec, text: entryText(a, key.length, sha, kec) };
}

/** One key per line: `<algo> <hex or base64>`. Blank lines and lines starting with # are skipped. Errors name their line. */
export function parseKeyLines(input: string): ParseResult {
  const entries: KeyEntry[] = [];
  const errors: LineError[] = [];
  const seen = new Set<string>();
  input.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const bad = (message: string) => errors.push({ line: i + 1, text: line.length > 60 ? line.slice(0, 57) + '...' : line, message });
    const parts = line.split(/\s+/);
    if (parts.length !== 2) return bad('write one key per line as: algorithm, a space, then the key in hex or base64');
    try {
      const e = makeEntry(parts[0], decodeKeyBytes(parts[1]));
      if (seen.has(e.text)) return bad('this key is already in the list');
      seen.add(e.text);
      entries.push(e);
    } catch (err) { bad((err as Error).message); }
  });
  if (entries.length > MAX_BATCH) errors.push({ line: 0, text: '', message: `one batch holds at most ${MAX_BATCH} keys; this list has ${entries.length}` });
  return { entries, errors };
}

/** The batch exactly as the realm takes it: lines in strictly ascending byte order (all ASCII), no trailing newline. */
export const batchText = (entries: KeyEntry[]): string => entries.map((e) => e.text).sort().join('\n');

const enc = (s: string) => new TextEncoder().encode(s);
export const sha256Hex = (s: string): string => bytesToHex(sha256(enc(s)));
export const keccakHex = (s: string): string => bytesToHex(keccak_256(enc(s)));

/** coalkeys.RegisterPayload(n, entries) */
export const registerPayload = (n: number | bigint, entries: string): string => `register:${n}:${sha256Hex(entries)}:${keccakHex(entries)}`;
/** The payload of Revoke(n) */
export const revokePayload = (n: number | bigint): string => `revoke:${n}`;

/** Reads a batch back from the realm: one entry per line; lines that do not parse are dropped, never invented. */
export function parseBatchText(text: string): { algo: string; length: number; sha: string; kec: string }[] {
  const out: { algo: string; length: number; sha: string; kec: string }[] = [];
  for (const l of text.split('\n')) {
    const m = /^([a-z0-9-]{1,32}):(\d+):([0-9a-f]{64}):([0-9a-f]{64})$/.exec(l.trim());
    if (m) out.push({ algo: m[1], length: Number(m[2]), sha: m[3], kec: m[4] });
  }
  return out;
}
