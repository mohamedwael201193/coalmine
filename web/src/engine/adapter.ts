/**
 * THE ADAPTER: everything that is specific to one generation of the realms lives here, so a new contract version
 * changes this file and not the key derivation, the Lamport code or the transaction code.
 *   1. realm names and paths
 *   2. the proof format (a Lamport signature is one byte string, sent as standard base64)
 *   3. the message format (the text a one-time key signs) and the call arguments
 * Current target: v4 (gno/BUILD_V4.md): coalseal, coalvault, coaltips, and the unchanged coalcanary3.
 */
import type { Keys } from './keys';
import { bytesToHex } from '../lib/hex';

// ---- 1. realm names and paths
export const DEFAULT_NAMESPACE = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
export const REGISTRY_REALM = 'coalseal';
export const VAULT_REALM = 'coalvault';

export type Consumer = 'coalvault' | 'coaltips';
/** Per consumer: the function that takes a one-time proof, and the payload prefix its message signs. */
export const CONSUMER_SPEC: Record<Consumer, { fn: string; prefix: string }> = {
  coalvault: { fn: 'Spend', prefix: 'spend' },
  coaltips: { fn: 'Withdraw', prefix: 'withdraw' },
};
export const CONSUMERS = Object.keys(CONSUMER_SPEC) as Consumer[];

export function realmPath(name: string, ns: string = DEFAULT_NAMESPACE): string {
  return name.startsWith('gno.land/') ? name : `gno.land/r/${ns}/${name}`;
}

// ---- constants of the format
export const LEAVES = 64;
/** After review: key 63 is reserved for Rotate (the contract refuses it in Authorize, Spend and Withdraw). */
export const ROTATE_LEAF = 63;
/** Leaves 0..62 are the spendable keys of one root pair (63 in all). */
export const SPEND_LEAVES = 63;
/** Two trees, each 256 secrets + 256 elements + 6 siblings of 32 bytes. */
export const PROOF_BYTES = 33_152;
export const MAX_PAYLOAD = 1024;

// ---- 3. message format
/**
 * sealcore.AuthMessage: the text whose per-tree digest a leaf signs. `rootShaHex` and `rootKecHex` are the account's
 * CURRENT roots (both trees, after the review the message holds both).
 */
export function authMessage(
  chainId: string, registry: string, consumer: string, addr: string, rootShaHex: string, rootKecHex: string, epoch: number, leaf: number, payload: string,
): string {
  return `coalseal:authorize:v4:${chainId}:${registry}:${consumer}:${addr}:${rootShaHex.toLowerCase()}:${rootKecHex.toLowerCase()}:${epoch}:${leaf}:${payload}`;
}

/** vaultcore4.SpendPayload / coaltips.WithdrawPayload. */
export const spendPayload = (consumer: Consumer, to: string, amount: bigint | number | string): string =>
  `${CONSUMER_SPEC[consumer].prefix}:${to}:${BigInt(amount)}`;

/** sealcore.RotatePayload. The consumer of a rotation is the registry itself. */
export const rotatePayload = (newRootSha: string, newRootKec: string): string => `rotate:${newRootSha.toLowerCase()}:${newRootKec.toLowerCase()}`;

// ---- 2. proof format
/** Standard base64 with padding: how a []byte argument travels in a transaction. */
export function proofB64(proof: Uint8Array): string {
  let s = '';
  for (let i = 0; i < proof.length; i += 0x8000) s += String.fromCharCode(...proof.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---- call arguments (every one is a string in a MsgCall)
export interface SealFields {
  address: string; index: number; account: number; pub33: string; chain32: string; rootSha: string; rootKec: string; salt32: string; h: string;
}
/** coalseal.SealWithKey(rootSha, rootKec). Sent by the account that is sealed. Reveals nothing about the seed. */
export const sealKeyArgs = (rootSha: string, rootKec: string): string[] => [rootSha.toLowerCase(), rootKec.toLowerCase()];
/** coalseal.Commit(h) */
export const commitArgs = (b: Pick<SealFields, 'h'>): string[] => [b.h];
/** coalseal.SealWithXpub(addr, pub, chainCode, index, rootSha, rootKec, salt), sent BY the account. */
export const sealXpubArgs = (b: SealFields): string[] => [b.address, b.pub33, b.chain32, String(b.index), b.rootSha, b.rootKec, b.salt32];
/** coalseal.Escalate(addr, k, c, account, index, rootSha, rootKec, salt). REVEALS m/44'/118'. */
export const escalateArgs = (k: Keys, b: SealFields): string[] =>
  [b.address, bytesToHex(k.coinK32), bytesToHex(k.coinC32), String(b.account), String(b.index), b.rootSha, b.rootKec, b.salt32];
/** coalvault.Spend / coaltips.Withdraw(addr, to, amount, leaf, proof) */
export const spendArgs = (addr: string, to: string, amount: bigint, leaf: number, proof: Uint8Array): string[] =>
  [addr, to, amount.toString(), String(leaf), proofB64(proof)];
/** coalseal.Rotate(addr, newRootSha, newRootKec, leaf, proof) */
export const rotateArgs = (addr: string, newRootSha: string, newRootKec: string, leaf: number, proof: Uint8Array): string[] =>
  [addr, newRootSha.toLowerCase(), newRootKec.toLowerCase(), String(leaf), proofB64(proof)];

// ---- coalkeys (gno/SPEC_KEYS.md)
/** coalkeys.Register(addr, leaf, entries, proof) */
export const registerArgs = (addr: string, leaf: number, entries: string, proof: Uint8Array): string[] =>
  [addr, String(leaf), entries, proofB64(proof)];
/** coalkeys.Revoke(addr, leaf, n, proof) */
export const revokeArgs = (addr: string, leaf: number, n: number, proof: Uint8Array): string[] =>
  [addr, String(leaf), String(n), proofB64(proof)];
