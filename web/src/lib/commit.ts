import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from './hex';

/**
 * Commit hashes exactly as sealcore computes them after the review (gno/BUILD_V4.md, "Changes after review" 2;
 * tools/rescue commitHashXpub and commitHashAncestor). One commit per tier: the site commits the one for the
 * tier it will reveal.
 *
 *   h_xpub     = sha256("coalseal:commit:v4:xpub:"     || addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(pub33 || chain32))
 *   h_ancestor = sha256("coalseal:commit:v4:ancestor:" || addr_ascii || rootSha32 || rootKec32 || salt32 || k32 || c32 || be32(account) || be32(index))
 *
 * addr_ascii is the bech32 string "g1..." as bytes. pub33 || chain32 is the ACCOUNT-level xpub m/44'/118'/a'.
 * h_ancestor binds the ancestor secret (k, c) itself, so it cannot be made without knowing it.
 */

const enc = (s: string) => new TextEncoder().encode(s);

function field(hex: string, bytes: number, what: string): Uint8Array {
  const b = hexToBytes(hex);
  if (b.length !== bytes) throw new Error(`${what} must be ${bytes} bytes`);
  return b;
}

function be32(i: number): Uint8Array {
  if (!Number.isInteger(i) || i < 0 || i > 0x7fffffff) throw new Error('account and index must be 0..2147483647');
  return new Uint8Array([i >>> 24, (i >>> 16) & 0xff, (i >>> 8) & 0xff, i & 0xff]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** h_xpub, for SealWithXpub. */
export function commitHashXpub(addr: string, rootShaHex: string, rootKecHex: string, salt32Hex: string, pub33Hex: string, chain32Hex: string): string {
  const digest = sha256(concat([field(pub33Hex, 33, 'pub33'), field(chain32Hex, 32, 'chain32')]));
  return bytesToHex(sha256(concat([
    enc('coalseal:commit:v4:xpub:'), enc(addr), field(rootShaHex, 32, 'rootSha'), field(rootKecHex, 32, 'rootKec'), field(salt32Hex, 32, 'salt'), digest,
  ])));
}

/** h_ancestor, for Escalate. `account` and `index` are the BIP-32 numbers of m/44'/118'/account'/0/index. */
export function commitHashAncestor(
  addr: string, rootShaHex: string, rootKecHex: string, salt32Hex: string, kHex: string, cHex: string, account: number, index: number,
): string {
  return bytesToHex(sha256(concat([
    enc('coalseal:commit:v4:ancestor:'), enc(addr), field(rootShaHex, 32, 'rootSha'), field(rootKecHex, 32, 'rootKec'), field(salt32Hex, 32, 'salt'),
    field(kHex, 32, 'k'), field(cHex, 32, 'c'), be32(account), be32(index),
  ])));
}
