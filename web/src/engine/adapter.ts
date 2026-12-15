/**
 * THE ADAPTER: everything that is specific to one generation of the realms lives here, so a new contract version
 * changes this file and not the key derivation, the Lamport code or the transaction code.
 *   1. realm names and paths
 *   2. the proof format (how a Lamport signature becomes call arguments)
 *   3. the message format (the text a one-time key signs) and the Seal/Commit/Escalate call arguments
 * Current target: v3 (coalqrc + coalmine3 / coaldrill3 / coaltipjar; gno/BUILD_V3.md).
 */
import type { Keys } from './keys';
import type { LamportSig } from './lamport';
import { bytesToHex } from '../lib/hex';

// ---- 1. realm names and paths
export const DEFAULT_NAMESPACE = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
export const REGISTRY_REALM = 'coalqrc';
export const VAULT_REALM = 'coalmine3';

export type Consumer = 'coalmine3' | 'coaldrill3' | 'coaltipjar';
/** Per consumer: the function that takes a one-time proof, and the payload prefix its message signs. */
export const CONSUMER_SPEC: Record<Consumer, { fn: string; prefix: string }> = {
  coalmine3: { fn: 'SpendLamport', prefix: 'spend' },
  coaldrill3: { fn: 'SpendLamport', prefix: 'spend' },
  coaltipjar: { fn: 'Withdraw', prefix: 'withdraw' },
};
export const CONSUMERS = Object.keys(CONSUMER_SPEC) as Consumer[];

export function realmPath(name: string, ns: string = DEFAULT_NAMESPACE): string {
  return name.startsWith('gno.land/') ? name : `gno.land/r/${ns}/${name}`;
}

// ---- 3. message format
/** qrc.AuthMessage: the text whose Lamport digest a leaf signs. */
export function authMessage(chainId: string, registry: string, consumer: string, addr: string, leaf: number, payload: string): string {
  return `coalqrc:authorize:v1:${chainId}:${registry}:${consumer}:${addr}:${leaf}:${payload}`;
}

/** coalmine:withdraw message of the drill Attempt. */
export function attemptMessage(chainId: string, addr: string, to: string, amount: bigint | number | string, nonce: bigint | number | string): string {
  return `coalmine:withdraw:${chainId}:${addr}:${to}:${BigInt(amount)}:${BigInt(nonce)}`;
}

/** The payload a consumer expects inside the signed message. */
export const spendPayload = (consumer: Consumer, to: string, amount: bigint | string): string => `${CONSUMER_SPEC[consumer].prefix}:${to}:${amount}`;

// ---- 2. proof format
/** The eight call arguments of SpendLamport / Withdraw: addr, to, amount, leaf, then the four proof blobs as hex. */
export function proofCallArgs(addr: string, to: string, amount: bigint, leaf: number, s: LamportSig): string[] {
  return [addr, to, amount.toString(), String(leaf), bytesToHex(s.sig), bytesToHex(s.other), bytesToHex(s.pathSha), bytesToHex(s.pathKec)];
}

// ---- Seal / Commit / Escalate call arguments
export interface SealFields {
  address: string; index: number; account: number; pub33: string; chain32: string; rootSha: string; rootKec: string; salt32: string; h: string;
}
/** coalqrc.Commit(hHex) */
export const commitArgs = (b: SealFields): string[] => [b.h];
/** coalqrc.Seal(addr, pubHex, chainHex, index, rootShaHex, rootKecHex, saltHex), sent BY the account. */
export const sealArgs = (b: SealFields): string[] => [b.address, b.pub33, b.chain32, String(b.index), b.rootSha, b.rootKec, b.salt32];
/** coalqrc.Escalate(addr, kHex, cHex, account, index, rootShaHex, rootKecHex, saltHex). REVEALS m/44'/118'. */
export const escalateArgs = (k: Keys, b: SealFields): string[] =>
  [b.address, bytesToHex(k.coinK32), bytesToHex(k.coinC32), String(b.account), String(b.index), b.rootSha, b.rootKec, b.salt32];
