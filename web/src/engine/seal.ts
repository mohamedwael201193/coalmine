/** Commit, Seal and SpendLamport arguments: port of tools/rescue (commitHash, cmdReveal, spendCall). */
import { sha256 } from '@noble/hashes/sha256';
import { commitHash } from '../lib/commit';
import { bytesToHex, hexToBytes } from '../lib/hex';
import type { Keys } from './keys';
import { Lamport, lamportVerify } from './lamport';
import { CONSUMER_SPEC, DEFAULT_NAMESPACE, REGISTRY_REALM, authMessage, proofCallArgs, realmPath, spendPayload, type Consumer, type SealFields } from './adapter';

export { DEFAULT_NAMESPACE, CONSUMERS, realmPath, commitArgs, sealArgs, escalateArgs, type Consumer } from './adapter';

/**
 * Deterministic 32-byte commit salt. The realm only needs a 32-byte blinder that is fixed between Commit and Seal
 * and unknown to others until Seal reveals it (p/qrc CommitHash, tools/rescue --salt). Deriving it from a hardened
 * branch of the seed means nothing has to be saved between the two steps: running the offline page again, even on
 * another computer, gives the same salt, the same commit hash h and so the same commit. coalqrc.Commit of an
 * already known h is not an error: it returns the height of the first sighting.
 */
export function saltOf(k: Keys): Uint8Array { return k.saltNode; }

/** Commit hash h = sha256(addr || rootSha || rootKec || salt || sha256(pub33 || chain32)). */
export type SealBundle = SealFields;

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
  const spec = CONSUMER_SPEC[r.consumer];
  if (!spec) throw new Error('unknown consumer ' + r.consumer);
  if (r.amount <= 0n) throw new Error('amount must be greater than zero');
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const payload = spendPayload(r.consumer, r.to, r.amount);
  const message = authMessage(r.chainId, realmPath(REGISTRY_REALM, ns), realmPath(r.consumer, ns), k.address, r.leaf, payload);
  const m = new TextEncoder().encode(message);
  const sig = lam.sign(r.leaf, m);
  if (!lamportVerify(m, r.leaf, sig, lam.rootSha, lam.rootKec)) throw new Error('internal error: self-check of the Lamport signature failed');
  return {
    fn: spec.fn, message, payload,
    args: proofCallArgs(k.address, r.to, r.amount, r.leaf, sig),
  };
}

/** Short fingerprint of a payload, used by the site to tell "same request again" from "a different payload". */
export function payloadFingerprint(r: Pick<SpendRequest, 'chainId' | 'consumer' | 'to' | 'amount'>): string {
  return bytesToHex(sha256(new TextEncoder().encode(`${r.chainId}|${r.consumer}|${r.to}|${r.amount}`))).slice(0, 16);
}

export { hexToBytes };
