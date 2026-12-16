/**
 * The 24 RECOVERY WORDS: new words, made in the browser, that are NOT the wallet's seed phrase. They only make the
 * 64 one-time keys of a seal. The BIP-39 checksum is mandatory: a mistyped word that is still a real word would
 * give other keys and a seal that nobody can sign (tools/rescue enforces the same; gno/BUILD_V4.md decision 4).
 * Nothing here stores, sends or logs the words.
 */
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { normalizeMnemonic } from './keys';

export const RECOVERY_WORDS = 24;

/** 24 fresh words from the browser's secure random source (256 bits of entropy). */
export function newRecoveryWords(): string {
  return generateMnemonic(wordlist, 256);
}

export type RecoveryCheck = { ok: true; words: string } | { ok: false; error: string };

/** Plain-words check of what a person typed or pasted. Returns the normalised phrase when it is right. */
export function checkRecoveryWords(input: string): RecoveryCheck {
  const words = normalizeMnemonic(input);
  const list = words ? words.split(' ') : [];
  if (list.length === 0) return { ok: false, error: 'Type the 24 recovery words.' };
  if (list.length !== RECOVERY_WORDS) return { ok: false, error: `That is ${list.length} word${list.length === 1 ? '' : 's'}. Recovery words are exactly 24.` };
  const unknown = list.find((w) => !wordlist.includes(w));
  if (unknown) return { ok: false, error: `"${unknown}" is not in the word list. Check the spelling.` };
  if (!validateMnemonic(words, wordlist)) return { ok: false, error: 'The 24 words do not add up (their built-in checksum fails). One word is wrong or in the wrong place.' };
  return { ok: true, words };
}

export const isValidRecovery = (s: string): boolean => checkRecoveryWords(s).ok;

/** The 64-byte BIP-39 seed (empty passphrase) of valid recovery words. Throws a plain message on bad words. */
export function recoverySeed(input: string): Uint8Array {
  const c = checkRecoveryWords(input);
  if (!c.ok) throw new Error(c.error);
  return mnemonicToSeedSync(c.words, '');
}

/** Three distinct word positions (0-based, ascending) to ask back, drawn from the secure random source. */
export function pickQuizPositions(n = 3, of = RECOVERY_WORDS): number[] {
  const pos = new Set<number>();
  const r = crypto.getRandomValues(new Uint32Array(64));
  for (const x of r) { pos.add(x % of); if (pos.size === n) break; }
  for (let i = 0; pos.size < n; i++) pos.add(i);
  return [...pos].sort((a, b) => a - b);
}
