/**
 * Every wallet-signed realm call lives here, so a signature change in the realms is a one-file edit.
 * Signatures are copied from the v3 realms (gno/BUILD_V3.md; gno/r/coalqrc, coalmine3, coaldrill3, coaltipjar):
 *
 *   coalmine3 / coaldrill3 (keys 'vault' / 'drillvault')
 *     Deposit(cur realm)                                   payable ugnot
 *     Request(cur realm, to address, amount int64) int64   returns 0 and logs a Hall row if the caller is sealed or the vault tripped
 *     Settle(cur realm, id int64) string                   "paid" or "void: <reason>"
 *     Attempt(cur realm, addr, to address, amount, nonce int64, sigHex string) string
 *   coalqrc (key 'qrc')
 *     Commit(cur realm, hHex string) int64
 *     Seal(cur realm, addr address, pubHex, chainHex string, index int64, rootShaHex, rootKecHex, saltHex string)   sent BY addr
 *     Escalate(cur realm, addr address, kHex, cHex string, account, index int64, rootShaHex, rootKecHex, saltHex string)
 *   coaltipjar (key 'tipjar')
 *     Tip(cur realm, to address)                           payable ugnot, `to` needs a FINAL seal
 *   coalcanary3 (key 'canary')
 *     Fund(cur realm)                                      payable ugnot, refused once the canary has sung
 *
 * MsgCall args are strings; binary values are plain hex (no 0x), integers are decimal int64.
 * SpendLamport and Withdraw (8 args, ~34 KB) are deliberately not here: they do not fit a wallet popup.
 * The guided rescue tool (tools/rescue, choice 4) signs and sends them from the user's computer.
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
  /** Shown as a red danger block: the call publishes something that cannot be taken back. */
  danger?: string;
}

/**
 * Gas requested per call. Measured on Onyx in the v3 live test (gno/V3_LIVE_TEST.md, "Gas measured"):
 * Commit 6.7M, Deposit ~8M, refused Request 10.6-12.5M, Settle 12.5M, Seal 541-552M, Escalate 804M, Attempt 1.50G.
 * Onyx charges the declared fee in full, so the limits keep modest headroom.
 */
export const GAS = { light: 100_000_000, seal: 800_000_000, escalate: 1_200_000_000, attempt: 2_000_000_000 } as const;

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
      { k: 'Settles', v: 'after the settle delay, unless the account is sealed first' },
      { k: 'If your account is sealed', v: 'refused and logged in the Hall of Thieves; nothing moves' },
    ],
    warning: 'At most 8 requests can be pending per account. A sealed account or a tripped vault does not abort the call: it returns 0 and writes a Hall of Thieves row under your address. The chain still charges the gas and a small storage deposit for that row.',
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
    warning: 'If the account was sealed in coalqrc (even provisionally) or the vault has tripped, Settle voids the request and the coins return to the balance instead of leaving.',
  };
}

export function commit(hashHex: string): CallSpec {
  const h = bytesArg(hashHex);
  return {
    title: 'Commit to a seal',
    realm: 'qrc',
    func: 'Commit',
    args: [h],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath('qrc') },
      { k: 'Function', v: 'Commit(hHex)' },
      { k: 'Commit hash', v: h, strong: true },
      { k: 'Reveals', v: 'nothing. It only fixes your place in line.' },
    ],
    warning: 'Seal or Escalate needs a commit at least 5 blocks old. Keep the salt the rescue tool printed: the seal reveals it.',
  };
}

export interface SealInput {
  addr: string;
  pub33: string;
  chain32: string;
  index: string;
  rootSha: string;
  rootKec: string;
  salt32: string;
}

export function seal(c: SealInput, D2: number): CallSpec {
  return {
    title: 'Seal your account to your seed',
    realm: 'qrc',
    func: 'Seal',
    args: [c.addr, bytesArg(c.pub33), bytesArg(c.chain32), c.index, bytesArg(c.rootSha), bytesArg(c.rootKec), bytesArg(c.salt32)],
    gasWanted: GAS.seal,
    review: [
      { k: 'Realm', v: realmPath('qrc') },
      { k: 'Function', v: 'Seal(addr, pubHex, chainHex, index, rootShaHex, rootKecHex, saltHex)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Address index', v: c.index },
      { k: 'SHA-256 root', v: bytesArg(c.rootSha) },
      { k: 'Keccak-256 root', v: bytesArg(c.rootKec) },
      { k: 'Final after', v: `${D2} blocks (provisional until then)` },
      { k: 'Gas requested', v: `${GAS.seal.toLocaleString('en-US')} (measured about 0.55 billion on Onyx)` },
    ],
    warning:
      'The wallet that signs must be the account itself: coalqrc refuses a Seal sent by anyone else. Sealing publishes a value shared by every account made from the same seed phrase. After that, if the key of any one of them leaks, all of them are open. Move coins out of the others first. From the moment it lands, curve-key Requests from this account are refused and logged, and any pending one is voided at Settle.',
  };
}

export interface EscalateInput {
  addr: string;
  k32: string;
  c32: string;
  account: string;
  index: string;
  rootSha: string;
  rootKec: string;
  salt32: string;
}

export const ESCALATE_DANGER =
  "This publishes your seed's hardened coin-type-118 key m/44'/118' (k32, c32) forever. Coin type 118 is shared with Cosmos: every account of this seed on gno.land and on every Cosmos-family chain (Cosmos Hub, Osmosis and the rest) becomes spendable by anyone who reads this transaction. Escalate is the last-resort answer to a hostile seal. Move everything else this seed holds first, and treat the seed as burned afterwards.";

export function escalate(c: EscalateInput): CallSpec {
  return {
    title: 'Escalate with the ancestor proof',
    realm: 'qrc',
    func: 'Escalate',
    args: [c.addr, bytesArg(c.k32), bytesArg(c.c32), c.account, c.index, bytesArg(c.rootSha), bytesArg(c.rootKec), bytesArg(c.salt32)],
    gasWanted: GAS.escalate,
    review: [
      { k: 'Realm', v: realmPath('qrc') },
      { k: 'Function', v: 'Escalate(addr, kHex, cHex, account, index, rootShaHex, rootKecHex, saltHex)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Account / index', v: `${c.account} / ${c.index}` },
      { k: 'SHA-256 root', v: bytesArg(c.rootSha) },
      { k: 'Keccak-256 root', v: bytesArg(c.rootKec) },
      { k: 'Publishes', v: "m/44'/118' private key and chain code", strong: true },
    ],
    warning: 'Any wallet may send this; the proof is the authority. It overrides an xpub seal while that seal is provisional.',
    danger: ESCALATE_DANGER,
  };
}

export function tip(to: string, ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Tip a sealed account',
    realm: 'tipjar',
    func: 'Tip',
    args: [to],
    sendUgnot: ugnot,
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath('tipjar') },
      { k: 'Function', v: 'Tip(to)' },
      { k: 'Tip goes to the jar of', v: to, strong: true },
      { k: 'You send', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Leaves the jar', v: 'only with a one-time Lamport signature of that seal' },
    ],
    warning: 'The jar refuses a tip to an address without a FINAL seal in coalqrc, and the whole call is then reverted. A tip cannot be taken back by you.',
  };
}

export function fundCanary(ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Add to the canary bounty',
    realm: 'canary',
    func: 'Fund',
    args: [],
    sendUgnot: ugnot,
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath('canary') },
      { k: 'Function', v: 'Fund()' },
      { k: 'You add', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Paid out', v: 'only to whoever signs for the challenge account' },
    ],
    warning: 'The bounty cannot be taken back. It leaves the realm only if someone signs for an account whose key nobody knows, which would mean the curve is broken.',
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
    warning: 'The signature check costs about 1.5 billion gas, so the network fee is about 4 GNOT on Onyx. The same signed message is recorded once; a repeat is answered "already recorded".',
  };
}
