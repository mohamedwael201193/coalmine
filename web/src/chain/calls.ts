/**
 * Every wallet-signed realm call lives here, so a signature change in the realms is a one-file edit.
 * Function names and argument order follow SPEC.md ("vault semantics"). If
 * gno/r/BUILD_REPORT.md disagrees, change this file only.
 */
import { realmPath, type RealmKey } from './networks';

/** How []byte / [32]byte arguments are passed in MsgCall string args. Adjust if the realm expects otherwise. */
export const BYTES_ARG: 'hex' | 'base64' = 'hex';

export type VaultInstance = Extract<RealmKey, 'vault' | 'drillvault'>;

export interface CallSpec {
  /** Short plain-English title for the review sheet. */
  title: string;
  realm: RealmKey;
  func: string;
  args: string[];
  sendUgnot?: bigint;
  gasWanted: number;
  /** Rows shown in the review sheet before signing. */
  review: { k: string; v: string; strong?: boolean }[];
  /** Plain warning shown in the sheet, if any. */
  warning?: string;
}

export const GAS = { light: 20_000_000, claim: 1_500_000_000 } as const;

/** ~1 ugnot per 1000 gas, with a floor, as a safe default fee. */
export function gasFeeFor(gasWanted: number): number {
  return Math.max(1_000_000, Math.ceil(gasWanted / 1000) * 2);
}

export function bytesArg(hex: string): string {
  const h = hex.replace(/^0x/i, '').toLowerCase();
  if (BYTES_ARG === 'hex') return h;
  const bin = h.match(/../g)!.map((x) => String.fromCharCode(parseInt(x, 16))).join('');
  return btoa(bin);
}

export function deposit(inst: VaultInstance, ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Deposit into the vault',
    realm: inst,
    func: 'Deposit',
    args: [],
    sendUgnot: ugnot,
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Deposit()' },
      { k: 'You send', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Credited to', v: 'your wallet address, inside the vault' },
    ],
    warning: 'Deposits are held by the realm. They leave only through Settle or a Lamport spend.',
  };
}

export function request(inst: VaultInstance, to: string, ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Request a withdrawal',
    realm: inst,
    func: 'Request',
    args: [to, ugnot.toString()],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Request(to, amount)' },
      { k: 'Pay to', v: to, strong: true },
      { k: 'Amount', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Settles', v: 'after the settle delay; any trip before then voids it' },
    ],
  };
}

export function settle(inst: VaultInstance, id: string): CallSpec {
  return {
    title: 'Settle a pending request',
    realm: inst,
    func: 'Settle',
    args: [id],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Settle(id)' },
      { k: 'Request id', v: id, strong: true },
    ],
    warning: 'If the vault has tripped, settling voids the request instead of paying it.',
  };
}

export function commit(inst: VaultInstance, hashHex: string): CallSpec {
  return {
    title: 'Commit to a claim',
    realm: inst,
    func: 'Commit',
    args: [bytesArg(hashHex)],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Commit(h)' },
      { k: 'Commit hash', v: hashHex, strong: true },
      { k: 'Reveals', v: 'nothing. It only fixes the order of claims.' },
    ],
    warning: 'A claim needs a commit that is at least 5 blocks old.',
  };
}

export interface ClaimInput {
  addr: string;
  pub33: string;
  chain32: string;
  index: string;
  root32: string;
  salt32: string;
}

export function claim(inst: VaultInstance, c: ClaimInput): CallSpec {
  return {
    title: 'Claim an account with the xpub reveal',
    realm: inst,
    func: 'Claim',
    args: [c.addr, bytesArg(c.pub33), bytesArg(c.chain32), c.index, bytesArg(c.root32), bytesArg(c.salt32)],
    gasWanted: GAS.claim,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Claim(addr, pub33, chain32, index, root32, salt32)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Index', v: c.index },
      { k: 'Lamport root', v: c.root32 },
      { k: 'Gas requested', v: `${GAS.claim.toLocaleString('en-US')} (the on-chain derivation is about 0.8 billion)` },
    ],
    warning:
      'This publishes the account-level xpub (public data, 69 bytes). Anyone holding a leaf private key could derive the account key from it. The offline CLI explains the ancestor escalation.',
  };
}
