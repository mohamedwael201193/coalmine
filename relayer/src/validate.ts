import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { z } from 'zod';

const ADDR = /^g1[a-z0-9]{38}$/;
const INT = /^[0-9]{1,15}$/;

export const attemptSchema = z
  .object({
    addr: z.string().regex(ADDR, 'addr must be a g1 address'),
    to: z.string().regex(ADDR, 'to must be a g1 address'),
    amount: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(INT, 'amount must be a positive integer (ugnot)')),
    nonce: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(INT, 'nonce must be a non-negative integer')),
    sig64: z.string().regex(/^[0-9a-fA-F]{128}$/, 'sig64 must be 128 hex chars'),
    /** The browser's own derived "thief address", echoed back and written into the tx memo. Never trusted for anything. */
    thief: z.string().regex(ADDR).optional(),
  })
  .strict();

export type AttemptBody = z.infer<typeof attemptSchema>;

export function withdrawMessage(chainId: string, b: Pick<AttemptBody, 'addr' | 'to' | 'amount' | 'nonce'>): string {
  return `coalmine:withdraw:${chainId}:${b.addr}:${b.to}:${BigInt(b.amount).toString()}:${BigInt(b.nonce).toString()}`;
}

function hexToBytes(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** ECDSA r||s over sha256(msg), accepting high-S like the realm does. */
export function verifyAttemptSig(chainId: string, b: AttemptBody, pub33Hex: string): boolean {
  try {
    const sig = hexToBytes(b.sig64.toLowerCase());
    return secp256k1.verify(sig, sha256(new TextEncoder().encode(withdrawMessage(chainId, b))), hexToBytes(pub33Hex), { lowS: false });
  } catch {
    return false;
  }
}

const B32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function polymod(values: number[]): number {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i];
  }
  return chk >>> 0;
}

/** True for a well-formed bech32 "g1..." address with a valid checksum (20-byte payload). */
export function isValidGnoAddress(a: string): boolean {
  if (!ADDR.test(a)) return false;
  const data = [...a.slice(2)].map((c) => B32.indexOf(c));
  if (data.some((x) => x < 0)) return false;
  const hrp = [...'g'].flatMap((c) => [c.charCodeAt(0) >> 5]).concat([0], [...'g'].map((c) => c.charCodeAt(0) & 31));
  return polymod([...hrp, ...data]) === 1;
}

export const fundSchema = z.object({ addr: z.string().regex(ADDR, 'addr must be a g1 address') }).strict();
