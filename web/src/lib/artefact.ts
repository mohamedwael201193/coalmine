import { hexToBytes } from './hex';

/**
 * Public BIP-32 test vector 1 (https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki).
 * Used ONLY as the hero artefact until the drill realm publishes its own key. The test suite
 * re-derives these bytes from the vector's seed, so they are not trusted from memory.
 */
export const TV1 = {
  seedHex: '000102030405060708090a0b0c0d0e0f',
  masterPrivHex: 'e8f32e723decf4051aefac8e2c93c9c5b214313817cdb01a1494b917c8436b35',
  masterChainHex: '873dff81c02f525623fd1fe5167eac3a55a049de3d314bb42ee227ffed37d508',
  /** m/0' (hardened child): compressed public key and chain code. */
  m0hPubHex: '035a784662a4a20a65bf6aab9ae98a6c068a81c52e4b032c0fb5400c706cfccc56',
  m0hChainHex: '47fdacbd0f1097043b78c63c20c34ef4ed9a111d980047ad16282c7ae6236141',
} as const;

export interface ArtefactBytes {
  /** 32-byte private key. */
  key: Uint8Array;
  /**
   * Vault chamber bytes. Spec mode: the 69-byte xpub reveal pub33 || chain32 || index4.
   * Live mode: the 33-byte published public key.
   */
  chamber: Uint8Array;
  chamberLabel: string;
  source: 'live' | 'spec';
  label: string;
}

export function specArtefact(): ArtefactBytes {
  const chamber = new Uint8Array(69);
  chamber.set(hexToBytes(TV1.m0hPubHex), 0);
  chamber.set(hexToBytes(TV1.m0hChainHex), 33);
  return {
    key: hexToBytes(TV1.masterPrivHex),
    chamber,
    chamberLabel: '69-byte xpub reveal (pub33, chain32, index4) from BIP-32 test vector 1, m/0′',
    source: 'spec',
    label: 'BIP-32 test vector 1 bytes (public spec data), not the drill key',
  };
}

export function liveArtefact(privHex: string, pubHex: string): ArtefactBytes {
  return {
    key: hexToBytes(privHex),
    chamber: hexToBytes(pubHex),
    chamberLabel: 'the 33-byte public key of the drill account',
    source: 'live',
    label: 'the drill account key, read from coaldrill3 on Onyx testnet',
  };
}

/**
 * The hero's key bytes. `null` while the drill key is still being read (show a neutral loading state, never the
 * test vector). The recorded test vector only when the read has finished without a usable live key.
 */
export function chooseArtefact(read: { pending: boolean; live: { privHex: string; pubHex: string } | null }): ArtefactBytes | null {
  if (read.pending) return null;
  if (read.live) {
    try { return liveArtefact(read.live.privHex, read.live.pubHex); } catch { /* malformed key: fall back to the recorded vector */ }
  }
  return specArtefact();
}
