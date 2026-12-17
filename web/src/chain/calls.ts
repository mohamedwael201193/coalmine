/**
 * Every wallet-signed realm call lives here, so a signature change in the realms is a one-file edit.
 * Signatures are copied from gno/BUILD_V4.md (section 2):
 *
 *   coalseal (key 'seal')
 *     SealWithKey(cur realm, rootSha, rootKec string)                                   sent by the account that is sealed
 *     Commit(cur realm, hHex string) int64
 *     SealWithXpub(cur realm, addr address, pub, chainCode string, index int64, rootSha, rootKec, salt string)   sent BY addr
 *     Escalate(cur realm, addr address, k, c string, account, index int64, rootSha, rootKec, salt string)       any wallet
 *     Rotate(cur realm, addr address, newRootSha, newRootKec string, leaf int64, proof []byte)                  anyone may send
 *   coalvault (key 'vault')
 *     Deposit(cur realm)  payable        Request(cur realm, to address, amount int64) int64        Settle(cur realm, id int64) string
 *     Spend(cur realm, addr, to address, amount, leaf int64, proof []byte)                          anyone may send
 *   coaltips (key 'tips')
 *     Tip(cur realm, to address)  payable, `to` needs a FINAL seal
 *   coalkeys (key 'keys'), gno/SPEC_KEYS.md
 *     Register(cur realm, addr address, leaf int64, entries string, proof []byte) int64
 *     Revoke(cur realm, addr address, leaf, n int64, proof []byte)
 *   coalcanary3 (key 'canary')
 *     Fund(cur realm)  payable, refused once the canary has sung
 *
 * MsgCall args are strings. Hex values are plain hex (no 0x), integers are decimal int64, and a []byte proof is
 * standard base64 (44,204 characters). Every call here is signed by a wallet; the Spend and Rotate proof is made in
 * the browser from the recovery words, so the one-time signature is the authority and any account may send it.
 */
import { realmPath, type RealmKey } from './networks';

export type VaultInstance = Extract<RealmKey, 'vault'>;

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
  /** Storage deposit the sender pays for the bytes this call adds, as measured on chain (ugnot). */
  depositUgnot?: number;
  /** Shown as a red danger block: the call publishes something that cannot be taken back. */
  danger?: string;
}

/**
 * Gas requested per call: the largest real use measured on Onyx (v4 live test, gno/V4_LIVE_TEST.md, section S8)
 * times 1.30, rounded up to 0.1M. Onyx charges the declared fee in full, so the limits stay tight, but a limit below
 * the real use fails the call and still pays its fee.
 *   light    Commit, Deposit, Tip, Request, Settle: measured 7.1M to 12.6M
 *   key      SealWithKey: 10.1M (first seal) to 23.2M (mainnet, later seals); it grows slowly with the number of seals, so the limit leaves room
 *   spend    Spend: 31.1M to 32.8M
 *   withdraw coaltips.Withdraw (Authorize inside it): 25.9M
 *   rotate   Rotate: 36.5M
 *   xpub     SealWithXpub replacing a key seal: 545.1M
 *   escalate Escalate replacing a key seal: 811.7M
 *   fund     canary Fund: not measured yet, kept at the old value
 */
/** Gas limit for coalkeys.Register. Measured on Onyx: 29.6M for 1 key, 222.6M for 64, 418.7M for 128; about 30 percent above that. */
export const keysRegisterGas = (keys: number): number => 36_000_000 + 4_100_000 * keys;

export const GAS = {
  light: 16_400_000,
  key: 45_000_000,
  spend: 42_700_000,
  withdraw: 33_800_000,
  rotate: 47_500_000,
  xpub: 708_700_000,
  escalate: 1_055_300_000,
  fund: 40_000_000,
  /** coalkeys.Revoke of a full batch: measured 109.6M on Onyx (gno/SPEC_KEYS.md). */
  revoke: 143_000_000,
} as const;

/** The chain minimum is 1 ugnot per 1000 gas and the declared fee is charged in full; 10 percent on top of the minimum. */
export function gasFeeFor(gasWanted: number): number {
  return Math.ceil((gasWanted / 1000) * 1.1) + 10;
}

/**
 * What a one-off fee-paying key needs for a call: its fee, the storage deposit (the SENDER pays it), and room to spare.
 * The leftover goes back to the account. Deposits measured on chain: Spend 0.35, Rotate 1.67, Register 0.45 plus about
 * 0.014 per key, Withdraw and Revoke next to nothing.
 */
export function helperFundUgnot(spec: CallSpec): bigint {
  return BigInt(Math.ceil((gasFeeFor(spec.gasWanted) * 1.3 + (spec.depositUgnot ?? 400_000) * 1.3 + 50_000) / 10_000) * 10_000);
}

/** Hex argument as the realm wants it: lowercase, no 0x prefix. */
export function bytesArg(hex: string): string {
  return hex.replace(/^0x/i, '').toLowerCase();
}

/** The word shown for a one-time signature argument in the review sheet. */
const PROOF_ROW = { k: 'One-time signature', v: 'made in this browser from your recovery words (33,152 bytes, 44,204 characters of base64)' };

export function sealWithKey(rootSha: string, rootKec: string, K: number, wait: string): CallSpec {
  return {
    title: 'Seal your account',
    realm: 'seal',
    func: 'SealWithKey',
    args: [bytesArg(rootSha), bytesArg(rootKec)],
    gasWanted: GAS.key,
    review: [
      { k: 'Realm', v: realmPath('seal') },
      { k: 'Function', v: 'SealWithKey(rootSha, rootKec)' },
      { k: 'SHA-256 root', v: bytesArg(rootSha) },
      { k: 'Keccak-256 root', v: bytesArg(rootKec) },
      { k: 'Reveals', v: 'nothing about your wallet seed phrase', strong: true },
      { k: 'Final after', v: `${K.toLocaleString('en-US')} blocks (${wait})` },
      { k: 'Storage deposit', v: 'about 1.6 GNOT, locked as a storage deposit for the seal state', strong: true },
    ],
    warning: `This seals the account that signs it. For ${wait} (until it is final) it is provisional: if a thief with your key sealed first, your seed phrase can still take it back. From the moment it lands, vaults that check coalseal refuse a normal-key withdrawal from this account.`,
  };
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
    warning: 'Deposits are held by the realm. They leave through Settle (a normal withdrawal that waits) or through a one-time signature from your recovery words. Deposit is refused for session keys: sign with your master key.',
  };
}

export function request(inst: VaultInstance, to: string, ugnot: bigint, gnotLabel: string, W: number): CallSpec {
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
      { k: 'Settles', v: `after ${W.toLocaleString('en-US')} blocks, unless the account is sealed first` },
      { k: 'If your account is sealed', v: 'refused and logged in the Hall of Thieves; nothing moves' },
    ],
    warning: 'At most 8 requests can be pending per account. A sealed account does not abort the call: it returns 0 and writes a Hall of Thieves row under your address. The chain still charges the gas and a small storage deposit for that row.',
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
    warning: 'If the account was sealed in coalseal (even provisionally) or the vault has tripped, Settle voids the request and the coins return to the balance instead of leaving. Anyone may settle.',
  };
}

/**
 * Commit for one tier. The xpub commit goes before SealWithXpub; the ancestor commit goes before Escalate. One commit
 * per tier: the realm refuses a reveal whose tier has no matching commit at least 5 blocks old.
 */
export function commit(hashHex: string, tier: 'xpub' | 'ancestor' = 'xpub'): CallSpec {
  const h = bytesArg(hashHex);
  const tierName = tier === 'xpub' ? 'xpub commit (for the seed proof, SealWithXpub)' : 'ancestor commit (for Escalate)';
  return {
    title: tier === 'xpub' ? 'Commit to a seed proof' : 'Commit to an escalate proof',
    realm: 'seal',
    func: 'Commit',
    args: [h],
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath('seal') },
      { k: 'Function', v: 'Commit(hHex)' },
      { k: 'Commit', v: tierName, strong: true },
      { k: 'Commit hash', v: h, strong: true },
      { k: 'Reveals', v: 'nothing. It only fixes your place in line.' },
    ],
    warning: 'The reveal needs a commit of the same tier at least 5 blocks old. Only a stronger proof replaces a seal, and the first seal of each kind stands. The offline page derives the same salt again, so nothing has to be saved between the two steps.',
  };
}

export interface XpubInput {
  addr: string;
  pub33: string;
  chain32: string;
  index: string;
  rootSha: string;
  rootKec: string;
  salt32: string;
}

export function sealWithXpub(c: XpubInput, D2: number, wait: string): CallSpec {
  return {
    title: 'Take the account back with your seed',
    realm: 'seal',
    func: 'SealWithXpub',
    args: [c.addr, bytesArg(c.pub33), bytesArg(c.chain32), c.index, bytesArg(c.rootSha), bytesArg(c.rootKec), bytesArg(c.salt32)],
    gasWanted: GAS.xpub,
    review: [
      { k: 'Realm', v: realmPath('seal') },
      { k: 'Function', v: 'SealWithXpub(addr, pub, chainCode, index, rootSha, rootKec, salt)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Address index', v: c.index },
      { k: 'SHA-256 root', v: bytesArg(c.rootSha) },
      { k: 'Keccak-256 root', v: bytesArg(c.rootKec) },
      { k: 'Final after', v: `${D2.toLocaleString('en-US')} blocks (${wait})` },
      { k: 'Gas requested', v: `${GAS.xpub.toLocaleString('en-US')} (the key derivation is the expensive part)` },
    ],
    warning:
      'The wallet that signs must be the account itself: coalseal refuses this call from anyone else. It publishes the account-level public key of your wallet seed. A thief who already holds one key of this wallet can then work out every other address of the same wallet account. Move coins out of those first.',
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
  "This publishes your seed's hardened coin-type-118 key m/44'/118' (k32, c32) forever. Coin type 118 is shared with Cosmos: every account of this seed on gno.land and on every Cosmos-family chain (Cosmos Hub, Osmosis and the rest) becomes spendable by anyone who reads this transaction. Escalate is the last-resort answer to a hostile seal when the account itself cannot send. Strangers can also seal every other account of this seed, gno.land addresses included, so move those coins out FIRST. Move everything else this seed holds too, and treat the seed as burned afterwards.";

export function escalate(c: EscalateInput): CallSpec {
  return {
    title: 'Escalate with the ancestor proof',
    realm: 'seal',
    func: 'Escalate',
    args: [c.addr, bytesArg(c.k32), bytesArg(c.c32), c.account, c.index, bytesArg(c.rootSha), bytesArg(c.rootKec), bytesArg(c.salt32)],
    gasWanted: GAS.escalate,
    review: [
      { k: 'Realm', v: realmPath('seal') },
      { k: 'Function', v: 'Escalate(addr, k, c, account, index, rootSha, rootKec, salt)' },
      { k: 'Account', v: c.addr, strong: true },
      { k: 'Account / index', v: `${c.account} / ${c.index}` },
      { k: 'SHA-256 root', v: bytesArg(c.rootSha) },
      { k: 'Keccak-256 root', v: bytesArg(c.rootKec) },
      { k: 'Publishes', v: "m/44'/118' private key and chain code", strong: true },
    ],
    warning: 'Any wallet may send this; the proof is the authority. It overrides a key seal or an xpub seal while that seal is not final.',
    danger: ESCALATE_DANGER,
  };
}

export function rotate(addr: string, newRootSha: string, newRootKec: string, leaf: number, args: string[]): CallSpec {
  return {
    title: 'Renew your one-time keys',
    realm: 'seal',
    func: 'Rotate',
    args,
    gasWanted: GAS.rotate,
    depositUgnot: 1_680_000,
    review: [
      { k: 'Realm', v: realmPath('seal') },
      { k: 'Function', v: 'Rotate(addr, newRootSha, newRootKec, leaf, proof)' },
      { k: 'Account', v: addr, strong: true },
      { k: 'New SHA-256 root', v: bytesArg(newRootSha) },
      { k: 'New Keccak-256 root', v: bytesArg(newRootKec) },
      { k: 'Old key used', v: `number ${leaf}, the renewal key (it is spent by this)`, strong: true },
      PROOF_ROW,
    ],
    warning: 'After this, only your NEW recovery words can sign. Write them down before you send. The old words stop working at once. The new roots must be new: a root this account used before is refused.',
  };
}

export function spend(addr: string, to: string, _ugnot: bigint, gnotLabel: string, leaf: number, args: string[]): CallSpec {
  return {
    title: 'Withdraw with your recovery words',
    realm: 'vault',
    func: 'Spend',
    args,
    gasWanted: GAS.spend,
    depositUgnot: 350_000,
    review: [
      { k: 'Realm', v: realmPath('vault') },
      { k: 'Function', v: 'Spend(addr, to, amount, leaf, proof)' },
      { k: 'From the vault balance of', v: addr },
      { k: 'Pay to', v: to, strong: true },
      { k: 'Amount', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'One-time key', v: `number ${leaf} of the 63 spend keys (it is spent by this)` },
      PROOF_ROW,
    ],
    warning: 'The signature, not the wallet that sends this, is what moves the coins. The wallet only pays the fee.',
  };
}

export function registerKeys(addr: string, n: number, count: number, leaf: number, args: string[]): CallSpec {
  return {
    title: 'Register new public keys',
    realm: 'keys',
    func: 'Register',
    args,
    gasWanted: keysRegisterGas(count),
    depositUgnot: 450_000 + 14_000 * count,
    review: [
      { k: 'Realm', v: realmPath('keys') },
      { k: 'Function', v: 'Register(addr, leaf, entries, proof)' },
      { k: 'Account', v: addr, strong: true },
      { k: 'Batch number', v: String(n) },
      { k: 'Keys in this batch', v: String(count), strong: true },
      { k: 'What goes on chain', v: 'only the SHA-256 and Keccak-256 digests of each key, never the key' },
      { k: 'One-time key', v: `number ${leaf} of the 63 spend keys (it is spent by this)` },
      PROOF_ROW,
    ],
    warning: 'The signature, not the wallet that sends this, is the authority. The wallet only pays the fee. A batch can be revoked later, and a revoked batch stays revoked.',
  };
}

export function revokeKeys(addr: string, n: number, leaf: number, args: string[]): CallSpec {
  return {
    title: 'Revoke a batch of keys',
    realm: 'keys',
    func: 'Revoke',
    args,
    gasWanted: GAS.revoke,
    depositUgnot: 5_000,
    review: [
      { k: 'Realm', v: realmPath('keys') },
      { k: 'Function', v: 'Revoke(addr, leaf, n, proof)' },
      { k: 'Account', v: addr, strong: true },
      { k: 'Batch to revoke', v: String(n), strong: true },
      { k: 'One-time key', v: `number ${leaf} of the 63 spend keys (it is spent by this)` },
      PROOF_ROW,
    ],
    warning: 'A revoked batch stays revoked for good.',
  };
}

export function tip(to: string, ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Tip a sealed account',
    realm: 'tips',
    func: 'Tip',
    args: [to],
    sendUgnot: ugnot,
    gasWanted: GAS.light,
    review: [
      { k: 'Realm', v: realmPath('tips') },
      { k: 'Function', v: 'Tip(to)' },
      { k: 'Tip goes to the jar of', v: to, strong: true },
      { k: 'You send', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Leaves the jar', v: 'only with a one-time signature of that seal' },
    ],
    warning: 'The jar refuses a tip to an address without a FINAL seal in coalseal, and the whole call is then reverted. A tip cannot be taken back by you.',
  };
}

export function fundCanary(ugnot: bigint, gnotLabel: string): CallSpec {
  return {
    title: 'Add to the canary bounty',
    realm: 'canary',
    func: 'Fund',
    args: [],
    sendUgnot: ugnot,
    gasWanted: GAS.fund,
    review: [
      { k: 'Realm', v: realmPath('canary') },
      { k: 'Function', v: 'Fund()' },
      { k: 'You add', v: `${gnotLabel} GNOT`, strong: true },
      { k: 'Paid out', v: 'only to whoever signs for the challenge account' },
    ],
    warning: 'The bounty cannot be taken back. It leaves the realm only if someone signs for an account whose key nobody knows, which would mean the curve is broken.',
  };
}
