/** Commit, SealWithXpub, Escalate, Rotate and Spend arguments: port of tools/rescue (commitHash, signProof, spendCall). */
import { sha256 } from '@noble/hashes/sha256';
import { commitHash } from '../lib/commit';
import { bytesToHex } from '../lib/hex';
import type { Keys } from './keys';
import { Lamport, lamportVerify } from './lamport';
import {
  CONSUMER_SPEC, DEFAULT_NAMESPACE, MAX_PAYLOAD, REGISTRY_REALM, authMessage, realmPath, rotateArgs, rotatePayload, spendArgs, spendPayload,
  type Consumer, type SealFields,
} from './adapter';


/**
 * Deterministic 32-byte commit salt. The realm only needs a 32-byte blinder that is fixed between Commit and the reveal
 * and unknown to others until the reveal shows it. Deriving it from a hardened branch of the wallet seed AND the two
 * roots means nothing has to be saved between the two steps: running the offline page again, even on another computer,
 * gives the same salt and so the same commit; and one salt is never reused with other roots.
 */
export function saltOf(k: Keys, rootShaHex: string, rootKecHex: string): Uint8Array {
  const p = new TextEncoder().encode(`coalmine/seal/salt/v4:${rootShaHex}:${rootKecHex}`);
  const b = new Uint8Array(k.saltNode.length + p.length);
  b.set(k.saltNode, 0); b.set(p, k.saltNode.length);
  return sha256(b);
}

export type SealBundle = SealFields;

/** Everything one run of the offline page hands to the site for a seed proof. Pass `salt` only to reproduce a Go vector. */
export function sealBundle(k: Keys, rootShaHex: string, rootKecHex: string, salt: Uint8Array = saltOf(k, rootShaHex, rootKecHex)): SealBundle {
  const s = bytesToHex(salt);
  return {
    address: k.address, index: k.index, account: k.account,
    pub33: bytesToHex(k.xpub33), chain32: bytesToHex(k.xchain32),
    rootSha: rootShaHex, rootKec: rootKecHex, salt32: s,
    h: commitHash(k.address, rootShaHex, rootKecHex, s, bytesToHex(k.xpub33), bytesToHex(k.xchain32)),
  };
}

/** What a one-time signature is bound to: the chain, the sealed account and the state of its seal right now. */
export interface SignContext {
  chainId: string;
  namespace?: string;
  /** The sealed account whose coins or seal move. */
  addr: string;
  /** Rotations so far (coalseal.Epoch). */
  epoch: number;
  leaf: number;
}

export interface Signed {
  message: string;
  payload: string;
  proof: Uint8Array;
}

function signPayload(lam: Lamport, ctx: SignContext, consumerPath: string, payload: string): Signed {
  if (payload.length > MAX_PAYLOAD) throw new Error('payload too long');
  if (!Number.isInteger(ctx.epoch) || ctx.epoch < 0) throw new Error('epoch must be 0 or more');
  const ns = ctx.namespace ?? DEFAULT_NAMESPACE;
  const message = authMessage(ctx.chainId, realmPath(REGISTRY_REALM, ns), consumerPath, ctx.addr, lam.rootShaHex, ctx.epoch, ctx.leaf, payload);
  const m = new TextEncoder().encode(message);
  const proof = lam.sign(ctx.leaf, m);
  if (!lamportVerify(m, ctx.leaf, proof, lam.rootSha, lam.rootKec)) throw new Error('internal error: self-check of the one-time signature failed');
  return { message, payload, proof };
}

export interface SpendRequest extends SignContext {
  consumer: Consumer;
  to: string;
  /** ugnot */
  amount: bigint;
}

export interface SpendCall extends Signed {
  fn: string;
  args: string[];
}

/** The consumer function and its five arguments, with the signature checked before it is returned. */
export function spendCall(lam: Lamport, r: SpendRequest): SpendCall {
  const spec = CONSUMER_SPEC[r.consumer];
  if (!spec) throw new Error('unknown consumer ' + r.consumer);
  if (r.amount <= 0n) throw new Error('amount must be greater than zero');
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(lam, r, realmPath(r.consumer, ns), spendPayload(r.consumer, r.to, r.amount));
  return { ...s, fn: spec.fn, args: spendArgs(r.addr, r.to, r.amount, r.leaf, s.proof) };
}

export interface RotateRequest extends SignContext {
  newRootSha: string;
  newRootKec: string;
}

/** coalseal.Rotate arguments: the OLD roots sign the new ones. */
export function rotateCall(oldLam: Lamport, r: RotateRequest): SpendCall {
  if (r.newRootSha.toLowerCase() === oldLam.rootShaHex || r.newRootKec.toLowerCase() === oldLam.rootKecHex) {
    throw new Error('the new roots must both differ from the current ones');
  }
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(oldLam, r, realmPath(REGISTRY_REALM, ns), rotatePayload(r.newRootSha, r.newRootKec));
  return { ...s, fn: 'Rotate', args: rotateArgs(r.addr, r.newRootSha, r.newRootKec, r.leaf, s.proof) };
}

/** Short fingerprint of a signed payload, used by the site to tell "same request again" from "a different payload". */
export function payloadFingerprint(r: { chainId: string; consumer: string; payload: string; epoch: number }): string {
  return bytesToHex(sha256(new TextEncoder().encode(`${r.chainId}|${r.consumer}|${r.epoch}|${r.payload}`))).slice(0, 16);
}
