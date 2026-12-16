/** Commit, SealWithXpub, Escalate, Rotate and Spend arguments: port of tools/rescue (commitHashXpub, commitHashAncestor, signProof, spendCall). */
import { sha256 } from '@noble/hashes/sha256';
import { commitHashAncestor, commitHashXpub } from '../lib/commit';
import { bytesToHex } from '../lib/hex';
import type { Keys } from './keys';
import { Lamport, lamportVerify } from './lamport';
import {
  CONSUMER_SPEC, DEFAULT_NAMESPACE, MAX_PAYLOAD, REGISTRY_REALM, ROTATE_LEAF, SPEND_LEAVES, authMessage, realmPath, registerArgs, revokeArgs, rotateArgs, rotatePayload, spendArgs, spendPayload,
  type Consumer, type SealFields,
} from './adapter';
import type { EscalateBundle } from './protocol';
import { KEYS_REALM, registerPayload, revokePayload } from './pubkeys';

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

/**
 * Everything one run of the offline page hands to the site for a seed proof (SealWithXpub, tier xpub). `h` is the
 * xpub commit: the site sends Commit(h) first and the reveal only works with that same commit. Pass `salt` only to
 * reproduce a Go vector.
 */
export function sealBundle(k: Keys, rootShaHex: string, rootKecHex: string, salt: Uint8Array = saltOf(k, rootShaHex, rootKecHex)): SealBundle {
  const s = bytesToHex(salt);
  return {
    address: k.address, index: k.index, account: k.account,
    pub33: bytesToHex(k.xpub33), chain32: bytesToHex(k.xchain32),
    rootSha: rootShaHex, rootKec: rootKecHex, salt32: s,
    h: commitHashXpub(k.address, rootShaHex, rootKecHex, s, bytesToHex(k.xpub33), bytesToHex(k.xchain32)),
  };
}

/**
 * Everything the offline page hands to the site for Escalate (tier ancestor, reveals m/44'/118'). `h` is the ANCESTOR
 * commit, which binds k and c, so the site must send Commit(h) for this tier before Escalate is possible.
 */
export function escalateBundle(k: Keys, rootShaHex: string, rootKecHex: string, salt: Uint8Array = saltOf(k, rootShaHex, rootKecHex)): EscalateBundle {
  const s = bytesToHex(salt);
  const kHex = bytesToHex(k.coinK32), cHex = bytesToHex(k.coinC32);
  return {
    address: k.address, kHex, cHex, account: k.account, index: k.index,
    rootSha: rootShaHex, rootKec: rootKecHex, salt32: s,
    h: commitHashAncestor(k.address, rootShaHex, rootKecHex, s, kHex, cHex),
  };
}

/** What a one-time signature is bound to: the chain, the sealed account and the state of its seal right now. */
/** Called with the leaf, the exact signed message and a signing function: lets the site keep one signature per leaf (lib/signLedger.ts). */
export type SignGuard = (leaf: number, message: string, sign: () => Uint8Array) => Uint8Array;

export interface SignContext {
  chainId: string;
  /** Per-tab guard against signing one leaf twice (optional for tests and the offline page). */
  guard?: SignGuard;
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

function signPayload(lam: Lamport, ctx: SignContext, consumerPath: string, payload: string, rotate: boolean): Signed {
  if (payload.length > MAX_PAYLOAD) throw new Error('payload too long');
  if (!Number.isInteger(ctx.epoch) || ctx.epoch < 0) throw new Error('epoch must be 0 or more');
  // leaf 63 is reserved for Rotate: Spend and Withdraw refuse it, Rotate must use it (the contract checks the same)
  if (!Number.isInteger(ctx.leaf) || ctx.leaf < 0 || ctx.leaf > ROTATE_LEAF) throw new Error('leaf must be 0..63');
  if (rotate && ctx.leaf !== ROTATE_LEAF) throw new Error('Rotate must be signed with leaf 63');
  if (!rotate && ctx.leaf === ROTATE_LEAF) throw new Error('leaf 63 is reserved for Rotate');
  const ns = ctx.namespace ?? DEFAULT_NAMESPACE;
  const message = authMessage(ctx.chainId, realmPath(REGISTRY_REALM, ns), consumerPath, ctx.addr, lam.rootShaHex, lam.rootKecHex, ctx.epoch, ctx.leaf, payload);
  const m = new TextEncoder().encode(message);
  const sign = () => lam.sign(ctx.leaf, m);
  const proof = ctx.guard ? ctx.guard(ctx.leaf, message, sign) : sign();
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
  if (r.leaf < 0 || r.leaf >= SPEND_LEAVES) throw new Error(`leaf must be 0..${SPEND_LEAVES - 1} (63 is reserved for Rotate)`);
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(lam, r, realmPath(r.consumer, ns), spendPayload(r.consumer, r.to, r.amount), false);
  return { ...s, fn: spec.fn, args: spendArgs(r.addr, r.to, r.amount, r.leaf, s.proof) };
}

export interface RotateRequest extends SignContext {
  newRootSha: string;
  newRootKec: string;
}

/**
 * coalseal.Rotate arguments: the OLD roots sign the new ones with leaf 63. Both new roots must differ from the current
 * ones here; the contract also refuses any root this account was ever bound to, so the caller must check its history.
 */
export function rotateCall(oldLam: Lamport, r: RotateRequest): SpendCall {
  if (r.leaf !== ROTATE_LEAF) throw new Error('Rotate must be signed with leaf 63');
  if (r.newRootSha.toLowerCase() === oldLam.rootShaHex || r.newRootKec.toLowerCase() === oldLam.rootKecHex) {
    throw new Error('the new roots must both differ from the current ones');
  }
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(oldLam, r, realmPath(REGISTRY_REALM, ns), rotatePayload(r.newRootSha, r.newRootKec), true);
  return { ...s, fn: 'Rotate', args: rotateArgs(r.addr, r.newRootSha, r.newRootKec, ROTATE_LEAF, s.proof) };
}

/** Short fingerprint of a signed payload, used by the site to tell "same request again" from "a different payload". */
export function payloadFingerprint(r: { chainId: string; consumer: string; payload: string; epoch: number }): string {
  return bytesToHex(sha256(new TextEncoder().encode(`${r.chainId}|${r.consumer}|${r.epoch}|${r.payload}`))).slice(0, 16);
}

export interface KeysRequest extends SignContext {
  /** The batch number this call gets or removes (per account, from 1). */
  n: number;
}

/** coalkeys.Register arguments: the leaf signs registerPayload(n, entries). */
export function registerCall(lam: Lamport, r: KeysRequest & { entries: string }): SpendCall {
  if (r.leaf < 0 || r.leaf >= SPEND_LEAVES) throw new Error(`leaf must be 0..${SPEND_LEAVES - 1} (63 is reserved for Rotate)`);
  if (!Number.isInteger(r.n) || r.n < 1) throw new Error('batch number starts at 1');
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(lam, r, realmPath(KEYS_REALM, ns), registerPayload(r.n, r.entries), false);
  return { ...s, fn: 'Register', args: registerArgs(r.addr, r.leaf, r.entries, s.proof) };
}

/** coalkeys.Revoke arguments: the leaf signs "revoke:n". */
export function revokeCall(lam: Lamport, r: KeysRequest): SpendCall {
  if (r.leaf < 0 || r.leaf >= SPEND_LEAVES) throw new Error(`leaf must be 0..${SPEND_LEAVES - 1} (63 is reserved for Rotate)`);
  if (!Number.isInteger(r.n) || r.n < 1) throw new Error('batch number starts at 1');
  const ns = r.namespace ?? DEFAULT_NAMESPACE;
  const s = signPayload(lam, r, realmPath(KEYS_REALM, ns), revokePayload(r.n), false);
  return { ...s, fn: 'Revoke', args: revokeArgs(r.addr, r.leaf, r.n, s.proof) };
}
