/** Dual-root Lamport keys (gno/p/lamport/README.md), a port of tools/rescue/lamport.go. */
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '../lib/hex';

const enc = (s: string) => new TextEncoder().encode(s);

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const kec = (b: Uint8Array) => keccak_256(b);
const sha = (...b: Uint8Array[]) => sha256(b.length === 1 ? b[0] : cat(...b));
const lelem = (x: Uint8Array) => kec(sha(x));

export const LEAVES = 64;
const SK_TAG = enc('coalmine/lamport/sk');

function lsk(seed: Uint8Array, leaf: number, j: number): Uint8Array {
  return sha(SK_TAG, seed, Uint8Array.of(leaf & 0xff), Uint8Array.of((j >> 8) & 0xff, j & 0xff));
}

function lpk(seed: Uint8Array, leaf: number): Uint8Array {
  const pk = new Uint8Array(512 * 32);
  for (let j = 0; j < 512; j++) pk.set(lelem(lsk(seed, leaf, j)), j * 32);
  return pk;
}

function buildTree(h: (b: Uint8Array) => Uint8Array, leaves: Uint8Array[]): Uint8Array[][] {
  const levels = [leaves];
  while (leaves.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < leaves.length / 2; i++) next.push(h(cat(Uint8Array.of(1), leaves[2 * i], leaves[2 * i + 1])));
    levels.push(next);
    leaves = next;
  }
  return levels;
}

export interface LamportSig { sig: Uint8Array; other: Uint8Array; pathSha: Uint8Array; pathKec: Uint8Array }

export class Lamport {
  readonly rootSha: Uint8Array;
  readonly rootKec: Uint8Array;
  private ts: Uint8Array[][];
  private tk: Uint8Array[][];

  constructor(private seed: Uint8Array) {
    const ls: Uint8Array[] = [];
    const lk: Uint8Array[] = [];
    for (let i = 0; i < LEAVES; i++) {
      const pk = lpk(seed, i);
      ls.push(sha(Uint8Array.of(0), pk));
      lk.push(kec(cat(Uint8Array.of(0), pk)));
    }
    this.ts = buildTree(sha, ls);
    this.tk = buildTree(kec, lk);
    this.rootSha = this.ts[this.ts.length - 1][0];
    this.rootKec = this.tk[this.tk.length - 1][0];
  }

  get rootShaHex() { return bytesToHex(this.rootSha); }
  get rootKecHex() { return bytesToHex(this.rootKec); }

  /** Sign msg with one-time leaf. The caller must never sign two different messages with one leaf. */
  sign(leaf: number, msg: Uint8Array): LamportSig {
    if (!Number.isInteger(leaf) || leaf < 0 || leaf >= LEAVES) throw new Error('leaf must be 0..63');
    const d = kec(sha(msg));
    const sig: Uint8Array[] = [];
    const other: Uint8Array[] = [];
    for (let i = 0; i < 256; i++) {
      const b = (d[i >> 3] >> (7 - (i % 8))) & 1;
      sig.push(lsk(this.seed, leaf, 2 * i + b));
      other.push(lelem(lsk(this.seed, leaf, 2 * i + 1 - b)));
    }
    const ps: Uint8Array[] = [];
    const pk: Uint8Array[] = [];
    let pos = leaf;
    for (let lv = 0; lv < 6; lv++) {
      ps.push(this.ts[lv][pos ^ 1]);
      pk.push(this.tk[lv][pos ^ 1]);
      pos >>= 1;
    }
    return { sig: cat(...sig), other: cat(...other), pathSha: cat(...ps), pathKec: cat(...pk) };
  }
}

/** Pure mirror of p/lamport.Verify, used as a pre-flight check before anything leaves the device. */
export function lamportVerify(msg: Uint8Array, leaf: number, s: LamportSig, rootSha: Uint8Array, rootKec: Uint8Array): boolean {
  if (s.sig.length !== 8192 || s.other.length !== 8192 || s.pathSha.length !== 192 || s.pathKec.length !== 192 || leaf < 0 || leaf > 63) return false;
  const d = kec(sha(msg));
  const pk = new Uint8Array(512 * 32);
  for (let i = 0; i < 256; i++) {
    const b = (d[i >> 3] >> (7 - (i % 8))) & 1;
    pk.set(lelem(s.sig.subarray(i * 32, (i + 1) * 32)), (2 * i + b) * 32);
    pk.set(s.other.subarray(i * 32, (i + 1) * 32), (2 * i + 1 - b) * 32);
  }
  let hs = sha(Uint8Array.of(0), pk);
  let hk = kec(cat(Uint8Array.of(0), pk));
  let pos = leaf;
  for (let lv = 0; lv < 6; lv++) {
    const ps = s.pathSha.subarray(lv * 32, (lv + 1) * 32);
    const pkc = s.pathKec.subarray(lv * 32, (lv + 1) * 32);
    if (pos & 1) { hs = sha(Uint8Array.of(1), ps, hs); hk = kec(cat(Uint8Array.of(1), pkc, hk)); }
    else { hs = sha(Uint8Array.of(1), hs, ps); hk = kec(cat(Uint8Array.of(1), hk, pkc)); }
    pos >>= 1;
  }
  return bytesToHex(hs) === bytesToHex(rootSha) && bytesToHex(hk) === bytesToHex(rootKec);
}

/** qrc.AuthMessage: the text whose Lamport digest a leaf signs. */
export function authMessage(chainId: string, registry: string, consumer: string, addr: string, leaf: number, payload: string): string {
  return `coalqrc:authorize:v1:${chainId}:${registry}:${consumer}:${addr}:${leaf}:${payload}`;
}

/** coalmine:withdraw message of the drill Attempt. */
export function attemptMessage(chainId: string, addr: string, to: string, amount: bigint | number | string, nonce: bigint | number | string): string {
  return `coalmine:withdraw:${chainId}:${addr}:${to}:${BigInt(amount)}:${BigInt(nonce)}`;
}
