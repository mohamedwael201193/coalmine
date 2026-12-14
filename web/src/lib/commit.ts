import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from './hex';

/**
 * Commit hash exactly as p/vaultcore computes it:
 *   h = sha256( addr_ascii || root32 || salt32 || sha256(pub33 || chain32) )
 * where addr_ascii is the bech32 string "g1..." as bytes (vaultcore.CommitHash, XpubDigest).
 */
export function commitHash(addr: string, root32Hex: string, salt32Hex: string, pub33Hex: string, chain32Hex: string): string {
  const root = hexToBytes(root32Hex), salt = hexToBytes(salt32Hex), pub = hexToBytes(pub33Hex), chain = hexToBytes(chain32Hex);
  if (root.length !== 32 || salt.length !== 32 || pub.length !== 33 || chain.length !== 32) throw new Error('bad field length');
  const digest = sha256(new Uint8Array([...pub, ...chain]));
  const a = new TextEncoder().encode(addr);
  const buf = new Uint8Array(a.length + 32 + 32 + 32);
  buf.set(a, 0); buf.set(root, a.length); buf.set(salt, a.length + 32); buf.set(digest, a.length + 64);
  return bytesToHex(sha256(buf));
}
