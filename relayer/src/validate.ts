import { z } from 'zod';

const ADDR = /^g1[a-z0-9]{38}$/;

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
