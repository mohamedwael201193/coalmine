/**
 * Every wallet-signed realm call lives here, so a signature change in the realms is a one-file edit.
 * Signatures are copied from gno/r/BUILD_REPORT.md ("Exported realm functions"); realms: coalmine (key 'vault'), coaldrill (key 'drillvault'):
 *
 *   Deposit(cur realm)                                   payable ugnot
 *   Request(cur realm, to address, amount int64) int64
 *   Settle(cur realm, id int64) string
 *   Commit(cur realm, hHex string) int64
 *   Claim(cur realm, addr address, pubHex, chainHex string, index int64, rootHex, saltHex string)
 *   Escalate(cur realm, addr address, kHex, cHex string, account, index int64, rootHex, saltHex string)
 *   Attempt(cur realm, addr, to address, amount, nonce int64, sigHex string) string
 *
 * MsgCall args are strings; binary values are plain hex (no 0x), integers are decimal int64.
 * SpendLamport is deliberately not here: its ~34 KB of arguments do not fit a wallet popup or a
 * Windows command line. Use tools/rescue (`rescue spend --out tx.json`, then gnokey sign + broadcast).
 */
import { realmPath, type RealmKey } from './networks';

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

/**
 * Gas requested per call. Measured in `gno test` (gno/r/BUILD_REPORT.md, excludes package load and
 * storage): Deposit 1.1M, Request 1.5M, Commit 1.7M, Settle 1.1M, Claim 527M, Escalate 774M, Attempt 1.48G (1.4957G on Onyx).
 * The limits leave headroom for package load. Onyx charges the declared fee in full, so keep them close.
 * Re-measure on Onyx once the realms are live and adjust here.
 */
export const GAS = { light: 250_000_000, claim: 1_000_000_000, escalate: 1_400_000_000, attempt: 2_400_000_000 } as const;

/** 2 ugnot per 1000 gas (twice the chain minimum of 1), so the fee is never below the floor. */
export function gasFeeFor(gasWanted: number): number {
  return Math.max(100_000, Math.ceil(gasWanted / 1000) * 2);
}

/** Hex argument as the realm wants it: lowercase, no 0x prefix. */
export function bytesArg(hex: string): string {
  return hex.replace(/^0x/i, '').toLowerCase();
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
    warning: 'Deposits are held by the realm. They leave only through Settle or a Lamport spend. Deposit is refused for session keys: sign with your master key.',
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
    warning: 'At most 8 requests can be pending per account. A bound or tripped vault refuses new requests.',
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
    warning: 'If the vault has tripped or the account is bound, settling voids the request instead of paying it.',
  };
}

export function commit(inst: VaultInstance, hashHex: string): CallSpec {
  const h = bytesArg(hashHex);
  return {
    title: 'Commit to a claim',
    realm: inst,
    func: 'Commit',
    args: [h],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Commit(hHex)' },
      { k: 'Commit hash', v: h, strong: true },
      { k: 'Reveals', v: 'nothing. It only fixes the order of claims.' },
    ],
    warning: 'Claim or Escalate needs a commit that is at least 5 blocks old.',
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
      { k: 'Function', v: 'Claim(addr, pubHex, chainHex, index, rootHex, saltHex)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Index', v: c.index },
      { k: 'Lamport root', v: bytesArg(c.root32) },
      { k: 'Gas requested', v: `${GAS.claim.toLocaleString('en-US')} (the on-chain derivation measured about 0.53 billion)` },
    ],
    warning:
      'This publishes the account-level xpub (public data, 69 bytes). Anyone holding a leaf private key could derive the account key from it. Escalate with the ancestor reveal beats a hostile xpub claim.',
  };
}

export interface EscalateInput {
  addr: string;
  k32: string;
  c32: string;
  account: string;
  index: string;
  root32: string;
  salt32: string;
}

export function escalate(inst: VaultInstance, c: EscalateInput): CallSpec {
  return {
    title: 'Escalate with the ancestor reveal',
    realm: inst,
    func: 'Escalate',
    args: [c.addr, bytesArg(c.k32), bytesArg(c.c32), c.account, c.index, bytesArg(c.root32), bytesArg(c.salt32)],
    gasWanted: GAS.escalate,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Escalate(addr, kHex, cHex, account, index, rootHex, saltHex)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Account / index', v: `${c.account} / ${c.index}` },
      { k: 'Lamport root', v: bytesArg(c.root32) },
    ],
    warning:
      'DANGER: this publishes the coin-level key m/44\'/118\' (k32, c32). Coin type 118 is shared with Cosmos: every address of this mnemonic on every 118 chain becomes spendable by anyone who reads the transaction. Do this only with a throwaway mnemonic, or to rescue an account from a thief when you are prepared to move everything else out first.',
  };
}

export interface AttemptInput {
  addr: string;
  to: string;
  amount: string;
  nonce: string;
  sig64: string;
}

/** A wallet user calls Attempt directly and appears in the Hall of Thieves under their OWN address. */
export function attempt(inst: VaultInstance, a: AttemptInput): CallSpec {
  return {
    title: 'Attempt a withdrawal with the published key',
    realm: inst,
    func: 'Attempt',
    args: [a.addr, a.to, a.amount, a.nonce, bytesArg(a.sig64)],
    gasWanted: GAS.attempt,
    review: [
      { k: 'Realm', v: realmPath(inst) },
      { k: 'Function', v: 'Attempt(addr, to, amount, nonce, sigHex)' },
      { k: 'Victim account', v: a.addr },
      { k: 'You want it sent to', v: a.to, strong: true },
      { k: 'Amount (ugnot)', v: a.amount },
      { k: 'Nonce', v: a.nonce },
      { k: 'Expected', v: 'valid key, refused: nothing moves, you are recorded under your wallet address' },
    ],
    warning: 'The signature check costs about 1.4 billion gas, so the network fee is a little over 2 GNOT on Onyx.',
  };
}
