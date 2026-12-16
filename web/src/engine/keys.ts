/**
 * BIP-39 and BIP-32 for gno.land accounts, a TypeScript port of tools/rescue/keys.go.
 * This file handles the WALLET seed phrase (Adena). It is needed only to prove the seed when someone else sealed
 * an account first. The 24 recovery words of a normal seal are a different thing: see recovery.ts.
 * Everything here is pure and offline: no network, no storage. Output matches the Go tool byte for byte
 * (engine.test.ts reads vectors.json, which a Go test of tools/rescue writes).
 */
import { sha256 } from '@noble/hashes/sha256';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { HDKey } from '@scure/bip32';
import { addressFromPub } from '../lib/signing';
import { bytesToHex } from '../lib/hex';

export const HARDENED = 0x80000000;
export const SEARCH_ADDRESSES = 100;

/** Collapse whitespace and lower-case, as the Go tool and every wallet do before checking a phrase. */
export function normalizeMnemonic(s: string): string {
  return s.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');
}

/** Word list and BIP-39 checksum. Any length a wallet uses (12, 15, 18, 21, 24). */
export function isValidMnemonic(s: string): boolean {
  const n = normalizeMnemonic(s);
  return n !== '' && validateMnemonic(n, wordlist);
}

/** A fresh 12-word wallet phrase (used only by the practice run, for a throwaway test account). */
export function newMnemonic(words: 12 | 24 = 12): string {
  return generateMnemonic(wordlist, words === 12 ? 128 : 256);
}

export const WORDLIST = wordlist;

export interface Keys {
  account: number;
  index: number;
  address: string;
  /** Leaf private key m/44'/118'/a'/0/i: the key Adena signs with. */
  priv: Uint8Array;
  pub33: Uint8Array;
  /** Account-level xpub m/44'/118'/a'. */
  xpub33: Uint8Array;
  xchain32: Uint8Array;
  /** Coin-level key m/44'/118' (shared with Cosmos): only for Escalate. */
  coinK32: Uint8Array;
  coinC32: Uint8Array;
  /** Secret seed-derived value used to blind the commit. Never printed on its own. */
  saltNode: Uint8Array;
}

function must(n: HDKey): { k: Uint8Array; c: Uint8Array } {
  if (!n.privateKey || !n.chainCode) throw new Error('internal error: missing key material');
  return { k: n.privateKey, c: n.chainCode };
}

const enc = (s: string) => new TextEncoder().encode(s);

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function seedOf(mnemonic: string): Uint8Array {
  const mn = normalizeMnemonic(mnemonic);
  if (!validateMnemonic(mn, wordlist)) throw new Error('not a valid BIP-39 phrase (checksum or word list)');
  return mnemonicToSeedSync(mn, '');
}

/** derive(mn, account, index) of tools/rescue. `seed` may be passed to skip the 2048 rounds of PBKDF2. */
export function derive(mnemonic: string, account: number, index: number, seed: Uint8Array = seedOf(mnemonic)): Keys {
  if (!Number.isInteger(account) || !Number.isInteger(index) || account < 0 || index < 0 || account >= HARDENED || index >= HARDENED) {
    throw new Error('account and index must be < 2^31');
  }
  const m = HDKey.fromMasterSeed(seed);
  const coin = m.derive("m/44'/118'");
  const acct = coin.deriveChild(account + HARDENED);
  const leaf = acct.deriveChild(0).deriveChild(index);
  const salt = m.deriveChild(7919 + HARDENED).deriveChild(account + HARDENED).deriveChild(index + HARDENED);
  const l = must(salt);
  const a = must(acct);
  const c = must(coin);
  const pub33 = leaf.publicKey!;
  return {
    account, index,
    address: addressFromPub(bytesToHex(pub33)),
    priv: must(leaf).k,
    pub33,
    xpub33: acct.publicKey!,
    xchain32: a.c,
    coinK32: c.k,
    coinC32: c.c,
    saltNode: sha256(cat(enc('coalmine/seal/salt/v1'), l.k, l.c)),
  };
}

/** Which of the first `limit` addresses (m/44'/118'/0'/0/i, what Adena lists) of this phrase is `address`. -1 if none. */
export function findIndex(mnemonic: string, address: string, limit = SEARCH_ADDRESSES): number {
  const seed = seedOf(mnemonic);
  const m = HDKey.fromMasterSeed(seed);
  const change = m.derive("m/44'/118'/0'/0");
  for (let i = 0; i < limit; i++) {
    if (addressFromPub(bytesToHex(change.deriveChild(i).publicKey!)) === address) return i;
  }
  return -1;
}

/** The first addresses of a phrase, as Adena shows them (account 0, index 0..n-1). */
export function listAddresses(mnemonic: string, n = 5): string[] {
  const m = HDKey.fromMasterSeed(seedOf(mnemonic));
  const change = m.derive("m/44'/118'/0'/0");
  return Array.from({ length: n }, (_, i) => addressFromPub(bytesToHex(change.deriveChild(i).publicKey!)));
}
