import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from './hex';

/**
 * Commit hash exactly as p/qrc computes it (gno/p/qrc/qrc.gno CommitHash, XpubDigest; tools/rescue commitHash):
 *   h = sha256( addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(pub33 || chain32) )
 * where addr_ascii is the bech32 string "g1..." as bytes and pub33 || chain32 is the ACCOUNT-level xpub m/44'/118'/a'.
 */
export function commitHash(addr: string, rootShaHex: string, rootKecHex: string, salt32Hex: string, pub33Hex: string, chain32Hex: string): string {
  const rs = hexToBytes(rootShaHex), rk = hexToBytes(rootKecHex), salt = hexToBytes(salt32Hex), pub = hexToBytes(pub33Hex), chain = hexToBytes(chain32Hex);
  if (rs.length !== 32 || rk.length !== 32 || salt.length !== 32 || pub.length !== 33 || chain.length !== 32) throw new Error('bad field length');
  const digest = sha256(new Uint8Array([...pub, ...chain]));
  const a = new TextEncoder().encode(addr);
  const buf = new Uint8Array(a.length + 32 * 4);
  buf.set(a, 0); buf.set(rs, a.length); buf.set(rk, a.length + 32); buf.set(salt, a.length + 64); buf.set(digest, a.length + 96);
  return bytesToHex(sha256(buf));
}
