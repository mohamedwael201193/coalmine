/**
 * The three short texts that travel between the site and the offline page (copy and paste, no network):
 *
 *   COALMINE-REQUEST-1:...  site -> offline page   "sign this move of coins" (chain, account number, sequence, vault, recipient, amount, leaf)
 *   COALMINE-SEAL-1:...     offline page -> site   commit hash and Seal arguments (public data only)
 *   COALMINE-ESCALATE-1:... offline page -> site   Escalate arguments (reveals m/44'/118', last resort)
 *   COALMINE-TX-1:...       offline page -> site   the signed transaction, ready to broadcast
 *
 * Every text is a prefix and base64url of UTF-8 JSON (the signed transaction: base64url of the tx bytes).
 * None of them ever holds a seed phrase or a private key; the Escalate text holds the one key that the
 * Escalate call publishes on purpose.
 */
import { commitHash } from '../lib/commit';
import { isHex } from '../lib/hex';
import { CONSUMERS, type Consumer, type SealBundle } from './seal';

export const P_REQUEST = 'COALMINE-REQUEST-1:';
export const P_SEAL = 'COALMINE-SEAL-1:';
export const P_ESCALATE = 'COALMINE-ESCALATE-1:';
export const P_TX = 'COALMINE-TX-1:';

const ADDR = /^g1[a-z0-9]{38}$/;
export const isAddress = (s: string) => ADDR.test(s);

export function b64urlEncode(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Uint8Array {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const jsonB64 = (o: unknown) => b64urlEncode(new TextEncoder().encode(JSON.stringify(o)));

function open(text: string, prefix: string, what: string): string {
  const t = text.replace(/\s+/g, '');
  if (!t) throw new Error('Nothing pasted yet.');
  if (!t.startsWith(prefix)) {
    const other = [P_REQUEST, P_SEAL, P_ESCALATE, P_TX].find((p) => t.startsWith(p));
    if (other) throw new Error(`This text is for something else (${other.slice(0, -3)}). Paste the ${what}.`);
    throw new Error(`This is not the ${what}. It starts with ${prefix.slice(0, -1)}.`);
  }
  return t.slice(prefix.length);
}

function openJson(text: string, prefix: string, what: string): Record<string, unknown> {
  const body = open(text, prefix, what);
  let j: unknown;
  try { j = JSON.parse(new TextDecoder().decode(b64urlDecode(body))); } catch { throw new Error(`The ${what} is damaged or cut short. Copy it again, all of it.`); }
  if (!j || typeof j !== 'object' || (j as { v?: unknown }).v !== 1) throw new Error(`The ${what} has an unknown version.`);
  return j as Record<string, unknown>;
}

const str = (o: Record<string, unknown>, k: string): string => {
  const v = o[k];
  if (typeof v !== 'string') throw new Error(`The text is missing "${k}".`);
  return v;
};
const hex = (o: Record<string, unknown>, k: string, bytes: number): string => {
  const v = str(o, k).toLowerCase();
  if (!isHex(v, bytes)) throw new Error(`"${k}" must be ${bytes * 2} hex characters.`);
  return v;
};
const num = (o: Record<string, unknown>, k: string, max = Number.MAX_SAFE_INTEGER): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) throw new Error(`"${k}" is not a valid number.`);
  return v;
};

// ---------------------------------------------------------------- seal

/** Extra, public context the offline page adds to a seal text. It is not part of the commit hash. */
export interface SealExtra {
  /** The first five addresses of the same seed phrase (account 0, index 0..4): they all share the published xpub. */
  siblings?: string[];
  /** True when the offline page made the seed phrase itself for sealing (a new account with no siblings in use). */
  fresh?: boolean;
}

export function encodeSeal(b: SealBundle, extra: SealExtra = {}): string {
  return P_SEAL + jsonB64({ v: 1, ...b, ...extra });
}

export function decodeSealText(text: string): { bundle: SealBundle; extra: SealExtra } {
  const bundle = decodeSeal(text);
  const o = openJson(text, P_SEAL, 'text from the offline page (seal)');
  const sib = Array.isArray(o.siblings) ? (o.siblings as unknown[]).filter((x): x is string => typeof x === 'string' && isAddress(x)).slice(0, 8) : undefined;
  return { bundle, extra: { siblings: sib, fresh: o.fresh === true } };
}

export function decodeSeal(text: string): SealBundle {
  const o = openJson(text, P_SEAL, 'text from the offline page (seal)');
  const b: SealBundle = {
    address: str(o, 'address'), account: num(o, 'account', 0x7fffffff), index: num(o, 'index', 0x7fffffff),
    pub33: hex(o, 'pub33', 33), chain32: hex(o, 'chain32', 32), rootSha: hex(o, 'rootSha', 32), rootKec: hex(o, 'rootKec', 32),
    salt32: hex(o, 'salt32', 32), h: hex(o, 'h', 32),
  };
  if (!isAddress(b.address)) throw new Error('The text holds no valid g1 address.');
  if (commitHash(b.address, b.rootSha, b.rootKec, b.salt32, b.pub33, b.chain32) !== b.h) throw new Error('The commit hash in this text does not match its other values. Copy it again from the offline page.');
  return b;
}

export interface EscalateBundle {
  address: string; kHex: string; cHex: string; account: number; index: number; rootSha: string; rootKec: string; salt32: string; h: string;
}

export function encodeEscalate(e: EscalateBundle): string {
  return P_ESCALATE + jsonB64({ v: 1, ...e });
}

export function decodeEscalate(text: string): EscalateBundle {
  const o = openJson(text, P_ESCALATE, 'text from the offline page (escalate)');
  const e: EscalateBundle = {
    address: str(o, 'address'), kHex: hex(o, 'kHex', 32), cHex: hex(o, 'cHex', 32), account: num(o, 'account', 0x7fffffff), index: num(o, 'index', 0x7fffffff),
    rootSha: hex(o, 'rootSha', 32), rootKec: hex(o, 'rootKec', 32), salt32: hex(o, 'salt32', 32), h: hex(o, 'h', 32),
  };
  if (!isAddress(e.address)) throw new Error('The text holds no valid g1 address.');
  return e;
}

// ---------------------------------------------------------------- request

export interface MoveRequest {
  chainId: string;
  namespace: string;
  accountNumber: number;
  sequence: number;
  /** The sealed account that owns the coins and pays the fee. */
  address: string;
  consumer: Consumer;
  to: string;
  /** ugnot as a decimal string */
  amount: string;
  leaf: number;
  gasWanted: number;
}

export function encodeRequest(r: MoveRequest): string {
  return P_REQUEST + jsonB64({ v: 1, ...r });
}

export function decodeRequest(text: string): MoveRequest {
  const o = openJson(text, P_REQUEST, 'request code from the site');
  const consumer = str(o, 'consumer') as Consumer;
  if (!CONSUMERS.includes(consumer)) throw new Error('The request names a vault this page does not know.');
  const r: MoveRequest = {
    chainId: str(o, 'chainId'), namespace: str(o, 'namespace'), accountNumber: num(o, 'accountNumber'), sequence: num(o, 'sequence'),
    address: str(o, 'address'), consumer, to: str(o, 'to'), amount: str(o, 'amount'), leaf: num(o, 'leaf', 63), gasWanted: num(o, 'gasWanted', 2_900_000_000),
  };
  if (!isAddress(r.address) || !isAddress(r.to)) throw new Error('The request holds an address that is not a g1 address.');
  if (!isAddress(r.namespace)) throw new Error('The request holds an invalid realm owner.');
  if (!/^[1-9][0-9]{0,17}$/.test(r.amount)) throw new Error('The request holds an invalid amount.');
  if (!/^[a-z0-9-]{3,32}$/.test(r.chainId)) throw new Error('The request holds an invalid chain id.');
  if (r.gasWanted < 1_000_000) throw new Error('The request holds an invalid gas limit.');
  return r;
}

// ---------------------------------------------------------------- signed tx

export function encodeTx(tx: Uint8Array): string { return P_TX + b64urlEncode(tx); }

export function decodeTxText(text: string): Uint8Array {
  const body = open(text, P_TX, 'signed transaction from the offline page');
  try { return b64urlDecode(body); } catch { throw new Error('The signed transaction is damaged or cut short. Copy it again, all of it.'); }
}

/** GNOT as the page shows it: up to 6 decimals, no trailing zeros. */
export function gnot(ugnot: bigint | number | string): string {
  const u = BigInt(ugnot);
  const whole = u / 1_000_000n, frac = (u % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}
