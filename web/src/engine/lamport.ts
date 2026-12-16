/**
 * Coalmine v4 one-time signatures: two trees of 64 Lamport keys, one that uses SHA-256 only and one that uses
 * Keccak-256 only, made from the 64-byte BIP-39 seed of 24 RECOVERY WORDS. A port of tools/rescue/lamport.go;
 * the Go tool is the second implementation and vectors.json (written by a Go test) pins every byte.
 *
 * After the second review the keys also depend on the account address and the rotation epoch (gno/BUILD_V4.md, D):
 *   secret  = HMAC-SHA512(seed, "coalmine/v4/<addr>/<epoch>/<tree>/<leaf>/<el>")[0:32]    el = 2*bit + value, 0..511
 *   element = H(secret)       pk = 0x00 || element(0..511)       leaf node = H(pk)       node = H(0x01 || l || r)
 *   proof   = SHA tree (secrets 8192, elements 8192, siblings 192) || Keccak tree (same)   = 33,152 bytes
 * epoch is 0 for the first roots of an account and c.epoch+1 for the roots of a Rotate.
 */
import { hmac } from '@noble/hashes/hmac';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { sha512 } from '@noble/hashes/sha512';
import { bytesToHex } from '../lib/hex';
import { LEAVES, PROOF_BYTES } from './adapter';

export { LEAVES, PROOF_BYTES };

const enc = (s: string) => new TextEncoder().encode(s);
const TREE_LEN = 8192 + 8192 + 192;

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

type Hash = (b: Uint8Array) => Uint8Array;
type Tree = 'sha256' | 'keccak256';
const HASH: Record<Tree, Hash> = { sha256: (b) => sha256(b), keccak256: (b) => keccak_256(b) };
const TREES: Tree[] = ['sha256', 'keccak256'];

/** The derivation domain of one secret. Address and epoch are part of it: one set of words gives other keys per account and per rotation. */
export const domainOf = (addr: string, epoch: number, tree: Tree, leaf: number, el: number): string =>
  `coalmine/v4/${addr}/${epoch}/${tree}/${leaf}/${el}`;

/** One keyed HMAC state, cloned per call, so the 64-byte seed is processed once. */
function secretFn(seed: Uint8Array, addr: string, epoch: number, tree: Tree) {
  const base = hmac.create(sha512, seed);
  return (leaf: number, el: number): Uint8Array => base.clone().update(enc(domainOf(addr, epoch, tree, leaf, el))).digest().slice(0, 32);
}

function leafNode(sec: (leaf: number, el: number) => Uint8Array, h: Hash, leaf: number): Uint8Array {
  const pk = new Uint8Array(1 + 512 * 32);
  for (let el = 0; el < 512; el++) pk.set(h(sec(leaf, el)), 1 + el * 32);
  return h(pk);
}

function buildLevels(h: Hash, leaves: Uint8Array[]): Uint8Array[][] {
  const levels = [leaves];
  let cur = leaves;
  while (cur.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < cur.length / 2; i++) next.push(h(cat(Uint8Array.of(1), cur[2 * i], cur[2 * i + 1])));
    levels.push(next);
    cur = next;
  }
  return levels;
}

const bit = (d: Uint8Array, i: number) => (d[i >> 3] >> (7 - (i % 8))) & 1;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

const checkArgs = (seed: Uint8Array, addr: string, epoch: number) => {
  if (seed.length !== 64) throw new Error('the recovery seed must be 64 bytes');
  if (!addr) throw new Error('the keys need the account address');
  if (!Number.isInteger(epoch) || epoch < 0) throw new Error('the epoch must be 0 or more');
};

/** Fingerprint of the seed (the first 8 bytes of SHA-256 of "coalmine/v4/ledger/" || seed): names the per-tab record, never the words. */
export function seedFingerprint(seed: Uint8Array): string {
  const p = enc("coalmine/v4/ledger/");
  return bytesToHex(sha256(cat(p, seed))).slice(0, 16);
}

export class Lamport {
  private constructor(
    readonly addr: string,
    readonly epoch: number,
    readonly fingerprint: string,
    readonly rootSha: Uint8Array,
    readonly rootKec: Uint8Array,
    private secrets: Record<Tree, (leaf: number, el: number) => Uint8Array>,
    private levels: Record<Tree, Uint8Array[][]>,
  ) {}

  get rootShaHex() { return bytesToHex(this.rootSha); }
  get rootKecHex() { return bytesToHex(this.rootKec); }

  /**
   * Builds both trees (about a second) for the keys of `addr` at `epoch`. Yields to the page between leaves and
   * reports progress 0..1. `seed` is the 64-byte BIP-39 seed of the recovery words.
   */
  static async create(seed: Uint8Array, addr: string, epoch: number, onProgress?: (p: number) => void): Promise<Lamport> {
    checkArgs(seed, addr, epoch);
    const secrets = {} as Record<Tree, (leaf: number, el: number) => Uint8Array>;
    const levels = {} as Record<Tree, Uint8Array[][]>;
    let done = 0;
    for (const t of TREES) {
      const sec = secretFn(seed, addr, epoch, t);
      secrets[t] = sec;
      const leaves: Uint8Array[] = [];
      for (let l = 0; l < LEAVES; l++) {
        leaves.push(leafNode(sec, HASH[t], l));
        done++;
        if (l % 4 === 3) { onProgress?.(done / (2 * LEAVES)); await tick(); }
      }
      levels[t] = buildLevels(HASH[t], leaves);
    }
    const top = (t: Tree) => levels[t][levels[t].length - 1][0];
    onProgress?.(1);
    return new Lamport(addr, epoch, seedFingerprint(seed), top('sha256'), top('keccak256'), secrets, levels);
  }

  /** Synchronous build, for tests and the offline page. */
  static createSync(seed: Uint8Array, addr: string, epoch: number): Lamport {
    checkArgs(seed, addr, epoch);
    const secrets = {} as Record<Tree, (leaf: number, el: number) => Uint8Array>;
    const levels = {} as Record<Tree, Uint8Array[][]>;
    for (const t of TREES) {
      const sec = secretFn(seed, addr, epoch, t);
      secrets[t] = sec;
      levels[t] = buildLevels(HASH[t], Array.from({ length: LEAVES }, (_, l) => leafNode(sec, HASH[t], l)));
    }
    const top = (t: Tree) => levels[t][levels[t].length - 1][0];
    return new Lamport(addr, epoch, seedFingerprint(seed), top('sha256'), top('keccak256'), secrets, levels);
  }

  /** A raw derivation sample, used by the tests against the Go tool. */
  secretOf(tree: Tree, leaf: number, el: number): Uint8Array { return this.secrets[tree](leaf, el); }

  private signTree(t: Tree, leaf: number, msg: Uint8Array): Uint8Array {
    const h = HASH[t];
    const d = h(msg);
    const sec = this.secrets[t];
    const sig: Uint8Array[] = [];
    const other: Uint8Array[] = [];
    for (let i = 0; i < 256; i++) {
      const b = bit(d, i);
      sig.push(sec(leaf, 2 * i + b));
      other.push(h(sec(leaf, 2 * i + 1 - b)));
    }
    const path: Uint8Array[] = [];
    let pos = leaf;
    for (let lv = 0; lv < 6; lv++) { path.push(this.levels[t][lv][pos ^ 1]); pos >>= 1; }
    return cat(...sig, ...other, ...path);
  }

  /** The 33,152-byte proof of `msg` by one-time `leaf`. The caller must never sign two different messages with one leaf. */
  sign(leaf: number, msg: Uint8Array): Uint8Array {
    if (!Number.isInteger(leaf) || leaf < 0 || leaf >= LEAVES) throw new Error('leaf must be 0..63');
    return cat(this.signTree('sha256', leaf, msg), this.signTree('keccak256', leaf, msg));
  }
}

function verifyTree(t: Tree, msg: Uint8Array, leaf: number, part: Uint8Array, root: Uint8Array): boolean {
  const h = HASH[t];
  const sig = part.subarray(0, 8192), other = part.subarray(8192, 16384), path = part.subarray(16384);
  const d = h(msg);
  const pk = new Uint8Array(1 + 512 * 32);
  for (let i = 0; i < 256; i++) {
    const b = bit(d, i);
    pk.set(h(sig.subarray(i * 32, (i + 1) * 32)), 1 + (2 * i + b) * 32);
    pk.set(other.subarray(i * 32, (i + 1) * 32), 1 + (2 * i + 1 - b) * 32);
  }
  let node = h(pk);
  let pos = leaf;
  for (let lv = 0; lv < 6; lv++) {
    const sib = path.subarray(lv * 32, (lv + 1) * 32);
    node = pos & 1 ? h(cat(Uint8Array.of(1), sib, node)) : h(cat(Uint8Array.of(1), node, sib));
    pos >>= 1;
  }
  return bytesToHex(node) === bytesToHex(root);
}

/** Mirror of p/lamport2.Check: BOTH trees must verify. Used as a pre-flight check before anything leaves the device. */
export function lamportVerify(msg: Uint8Array, leaf: number, proof: Uint8Array, rootSha: Uint8Array, rootKec: Uint8Array): boolean {
  if (!Number.isInteger(leaf) || leaf < 0 || leaf >= LEAVES || proof.length !== PROOF_BYTES || rootSha.length !== 32 || rootKec.length !== 32) return false;
  return verifyTree('sha256', msg, leaf, proof.subarray(0, TREE_LEN), rootSha) && verifyTree('keccak256', msg, leaf, proof.subarray(TREE_LEN), rootKec);
}
