import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { bech32 } from '@scure/base';
import { bytesToHex, hexToBytes } from './hex';

export interface WithdrawParams {
  chainId: string;
  /** The vault account whose published key signs. */
  addr: string;
  /** Destination the thief wants the coins sent to. */
  to: string;
  /** Integer amount in ugnot, decimal string. */
  amount: string;
  /** int64 as a decimal string. */
  nonce: string;
}

/** Exact message from SPEC.md: sha256("coalmine:withdraw:"+chainid+":"+addr+":"+to+":"+amount+":"+nonce). */
export function withdrawMessage(p: WithdrawParams): string {
  return `coalmine:withdraw:${p.chainId}:${p.addr}:${p.to}:${p.amount}:${p.nonce}`;
}

export function withdrawHash(p: WithdrawParams): Uint8Array {
  return sha256(new TextEncoder().encode(withdrawMessage(p)));
}

export function pubFromPriv(privHex: string): string {
  return bytesToHex(secp256k1.getPublicKey(hexToBytes(privHex), true));
}

/** Gno / Cosmos style address: bech32("g", ripemd160(sha256(compressed pubkey))). */
export function addressFromPub(pubHex: string): string {
  const h = ripemd160(sha256(hexToBytes(pubHex)));
  return bech32.encode('g', bech32.toWords(h));
}

export interface SignedWithdraw {
  message: string;
  hashHex: string;
  sigHex: string;
  pubHex: string;
}

/** ECDSA over the withdraw hash with the published key. Compact 64-byte r||s. */
export function signWithdraw(privHex: string, p: WithdrawParams): SignedWithdraw {
  const priv = hexToBytes(privHex);
  if (priv.length !== 32) throw new Error('private key must be 32 bytes');
  const hash = withdrawHash(p);
  const sig = secp256k1.sign(hash, priv);
  return {
    message: withdrawMessage(p),
    hashHex: bytesToHex(hash),
    sigHex: bytesToHex(sig.toCompactRawBytes()),
    pubHex: bytesToHex(secp256k1.getPublicKey(priv, true)),
  };
}

export function verifyWithdraw(pubHex: string, hashHex: string, sigHex: string): boolean {
  try {
    return secp256k1.verify(hexToBytes(sigHex), hexToBytes(hashHex), hexToBytes(pubHex), { lowS: false });
  } catch {
    return false;
  }
}

/** A throwaway destination: random key, only the address is kept. */
export function freshAddress(): string {
  const priv = secp256k1.utils.randomPrivateKey();
  return addressFromPub(bytesToHex(secp256k1.getPublicKey(priv, true)));
}

/** Realm nonce is an int64 in decimal (vaultcore.AttemptMessage). 48 random bits stay far below 2^53. */
export function randomNonce(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  let n = 0;
  for (const x of b) n = n * 256 + x;
  return String(n + 1);
}
