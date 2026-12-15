/** Commit, Seal and SpendLamport arguments: port of tools/rescue (commitHash, cmdReveal, spendCall). */
import { sha256 } from '@noble/hashes/sha256';
import { commitHash } from '../lib/commit';
import { bytesToHex, hexToBytes } from '../lib/hex';
import type { Keys } from './keys';
import { Lamport, authMessage, lamportVerify } from './lamport';

export const DEFAULT_NAMESPACE = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';

export type Consumer = 'coalmine3' | 'coaldrill3' | 'coaltipjar';
const SPEC: Record<Consumer, { fn: string; prefix: string }> = {
  coalmine3: { fn: 'SpendLamport', prefix: 'spend' },
  coaldrill3: { fn: 'SpendLamport', prefix: 'spend' },
  coaltipjar: { fn: 'Withdraw', prefix: 'withdraw' },
};
export const CONSUMERS = Object.keys(SPEC) as Consumer[];

export function realmPath(name: string, ns: string = DEFAULT_NAMESPACE): string {
  return name.startsWith('gno.land/') ? name : `gno.land/r/${ns}/${name}`;
}

/**
 * Deterministic 32-byte commit salt. The realm only needs a 32-byte blinder that is fixed between Commit and Seal
 * and unknown to others until Seal reveals it (p/qrc CommitHash, tools/rescue --salt). Deriving it from a hardened
 * branch of the seed means nothing has to be saved between the two steps: running the offline page again, even on
 * another computer, gives the same salt, the same commit hash h and so the same commit. coalqrc.Commit of an
 * already known h is not an error: it returns the height of the first sighting.
 */
export function saltOf(k: Keys): Uint8Array { return k.saltNode; }

export interface SealBundle {
  address: string;
  index: number;
  account: number;
  pub33: string;
  chain32: string;
  rootSha: string;
  rootKec: string;
  salt32: string;
  /** Commit hash h = sha256(addr || rootSha || rootKec || salt || sha256(pub33 || chain32)). */
  h: string;
}

/** Everything one run of the offline page hands to the site for a seal. Pass `salt` only to reproduce a Go vector. */
export function sealBundle(k: Keys, lam: Lamport, salt: Uint8Array = saltOf(k)): SealBundle {
  const rootSha = lam.rootShaHex, rootKec = lam.rootKecHex;
  const s = bytesToHex(salt);
  return {
    address: k.address, index: k.index, account: k.account,
    pub33: bytesToHex(k.xpub33), chain32: bytesToHex(k.xchain32),
    rootSha, rootKec, salt32: s,
    h: commitHash(k.address, rootSha, rootKec, s, bytesToHex(k.xpub33), bytesToHex(k.xchain32)),
  };
}

/** coalqrc.Commit(hHex) arguments. */
export const commitArgs = (b: SealBundle): string[] => [b.h];
/** coalqrc.Seal(addr, pubHex, chainHex, index, rootShaHex, rootKecHex, saltHex), sent BY the account. */
export const sealArgs = (b: SealBundle): string[] => [b.address, b.pub33, b.chain32, String(b.index), b.rootSha, b.rootKec, b.salt32];
/** coalqrc.Escalate(addr, kHex, cHex, account, index, rootShaHex, rootKecHex, saltHex). REVEALS m/44'/118'. */
export const escalateArgs = (k: Keys, b: SealBundle): string[] =>
  [b.address, bytesToHex(k.coinK32), bytesToHex(k.coinC32), String(b.account), String(b.index), b.rootSha, b.rootKec, b.salt32];

export interface SpendRequest {
  chainId: string;
  namespace?: string;
  consumer: Consumer;
  to: string;
  /** ugnot */
  amount: bigint;
  leaf: number;
}

export interface SpendCall {
  fn: string;
  args: string[];
  message: string;
  payload: string;
}

/** The consumer function and its eight arguments, with the signature checked before it is returned. */
export function spendCall(k: Keys, lam: Lamport, r: SpendRequest): SpendCall {
  const spec = SPEC[r.consumer];
  if (!spec) throw new Error('unknown consumer ' + r.consumer);
  if (r.amount <= 0n) throw new Error('amount must be greater than zero');
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const payload = `${spec.prefix}:${r.to}:${r.amount}`;
  const message = authMessage(r.chainId, realmPath('coalqrc', ns), realmPath(r.consumer, ns), k.address, r.leaf, payload);
  const m = new TextEncoder().encode(message);
  const sig = lam.sign(r.leaf, m);
  if (!lamportVerify(m, r.leaf, sig, lam.rootSha, lam.rootKec)) throw new Error('internal error: self-check of the Lamport signature failed');
  return {
    fn: spec.fn, message, payload,
    args: [k.address, r.to, r.amount.toString(), String(r.leaf), bytesToHex(sig.sig), bytesToHex(sig.other), bytesToHex(sig.pathSha), bytesToHex(sig.pathKec)],
  };
}

/** Short fingerprint of a payload, used by the site to tell "same request again" from "a different payload". */
export function payloadFingerprint(r: Pick<SpendRequest, 'chainId' | 'consumer' | 'to' | 'amount'>): string {
  return bytesToHex(sha256(new TextEncoder().encode(`${r.chainId}|${r.consumer}|${r.to}|${r.amount}`))).slice(0, 16);
}

export { hexToBytes };
