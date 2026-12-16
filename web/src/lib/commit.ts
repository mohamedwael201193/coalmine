import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from './hex';

/**
 * Commit hash exactly as sealcore computes it (gno/BUILD_V4.md, "Commit hash"; tools/rescue commitHash):
 *   h = sha256( "coalseal:commit:v4:" || addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(pub33 || chain32) )
 * where addr_ascii is the bech32 string "g1..." as bytes and pub33 || chain32 is the ACCOUNT-level xpub m/44'/118'/a'.
 */
export function commitHash(addr: string, rootShaHex: string, rootKecHex: string, salt32Hex: string, pub33Hex: string, chain32Hex: string): string {
  const rs = hexToBytes(rootShaHex), rk = hexToBytes(rootKecHex), salt = hexToBytes(salt32Hex), pub = hexToBytes(pub33Hex), chain = hexToBytes(chain32Hex);
  if (rs.length !== 32 || rk.length !== 32 || salt.length !== 32 || pub.length !== 33 || chain.length !== 32) throw new Error('bad field length');
  const digest = sha256(new Uint8Array([...pub, ...chain]));
  const prefix = new TextEncoder().encode('coalseal:commit:v4:');
  const a = new TextEncoder().encode(addr);
  const buf = new Uint8Array(prefix.length + a.length + 32 * 4);
  buf.set(prefix, 0); buf.set(a, prefix.length);
  const o = prefix.length + a.length;
  buf.set(rs, o); buf.set(rk, o + 32); buf.set(salt, o + 64); buf.set(digest, o + 96);
  return bytesToHex(sha256(buf));
}
