export type NetId = 'testnet' | 'mainnet';

const env = import.meta.env as Record<string, string | undefined>;

export const NAMESPACE: string = env.VITE_NAMESPACE || 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';

export interface Network {
  id: NetId;
  label: string;
  rpc: string;
  /** Expected chain id; the live value is read from the RPC status. */
  chainId: string;
  gnoweb: string;
  explorer: string;
}

export const NETWORKS: Record<NetId, Network> = {
  testnet: {
    id: 'testnet',
    label: 'Testnet (Onyx)',
    rpc: env.VITE_RPC_TESTNET || 'https://rpc.onyx.testnets.gno.land:443',
    chainId: env.VITE_CHAIN_TESTNET || 'onyx-1',
    gnoweb: env.VITE_GNOWEB_TESTNET || 'https://onyx.testnets.gno.land',
    explorer: 'https://gnoscan.io',
  },
  mainnet: {
    id: 'mainnet',
    label: 'Mainnet (gnoland-1)',
    rpc: env.VITE_RPC_MAINNET || 'https://rpc.gno.land:443',
    chainId: 'gnoland-1',
    gnoweb: 'https://gno.land',
    explorer: 'https://gnoscan.io',
  },
};

/** The v4 realms. Testnet and mainnet use the same names under the same namespace. */
export type RealmKey = 'seal' | 'vault' | 'tips' | 'canary' | 'keys';

export const REALM_KEYS: RealmKey[] = ['seal', 'vault', 'tips', 'canary', 'keys'];

/**
 * On-chain realm name per app key (gno/BUILD_V4.md):
 *   coalseal    the registry: SealWithKey, Commit, SealWithXpub, Escalate, Rotate, Authorize (holds no coins)
 *   coalvault   the production vault: Deposit, Request, Settle, Spend
 *   coaltips    the smallest consumer of Authorize: a sealed tip jar
 *   coalcanary3 the canary (live since v3, reused unchanged)
 *   coalkeys    registers new public keys, signed by a one-time key (gno/SPEC_KEYS.md)
 */
export const REALM_NAME: Record<RealmKey, string> = {
  seal: 'coalseal',
  vault: 'coalvault',
  tips: 'coaltips',
  canary: 'coalcanary3',
  keys: 'coalkeys',
};

/** The v3 realms, still on chain. Only recorded evidence points at them. */
export const V3_REALM_NAMES = ['coalqrc', 'coalmine3', 'coaldrill3', 'coaltipjar', 'coalcanary3'] as const;

/** Human label for a realm key, as the pages name it. */
export const REALM_LABEL: Record<RealmKey, string> = {
  seal: 'coalseal (seal registry)',
  vault: 'coalvault (vault)',
  tips: 'coaltips (tip jar)',
  canary: 'coalcanary3 (canary)',
  keys: 'coalkeys (new public keys)',
};

/**
 * Per-chain windows (gno/BUILD_V4.md, "Rules"). The realms pick them from the chain id.
 *   K   blocks until a key seal is final (a thief's seal can be overturned until then)
 *   D2  blocks until an xpub or ancestor seal is final
 *   W   settle delay of a normal-key Request, in blocks
 *   N   minimum commit age before a seed proof
 * `secondsPerBlock` is only the starting estimate for "about how long"; pages measure the real value from the chain.
 */
export const CHAIN_PARAMS: Record<NetId, { K: number; D2: number; W: number; N: number; secondsPerBlock: number }> = {
  testnet: { K: 40, D2: 20, W: 30, N: 5, secondsPerBlock: 3 },
  mainnet: { K: 21_600, D2: 1_200, W: 1_200, N: 5, secondsPerBlock: 4 },
};

export function realmPath(key: RealmKey): string {
  return `gno.land/r/${NAMESPACE}/${REALM_NAME[key]}`;
}

export function realmSourceUrl(net: NetId, key: RealmKey): string {
  return `${NETWORKS[net].gnoweb}/r/${NAMESPACE}/${REALM_NAME[key]}$source`;
}

export function realmUrl(net: NetId, key: RealmKey, render = ''): string {
  return `${NETWORKS[net].gnoweb}/r/${NAMESPACE}/${REALM_NAME[key]}${render ? ':' + render : ''}`;
}

/** Where a v3 realm of the recorded evidence lives (its source stays readable). */
export function v3SourceUrl(net: NetId, name: (typeof V3_REALM_NAMES)[number]): string {
  return `${NETWORKS[net].gnoweb}/r/${NAMESPACE}/${name}$source`;
}

export function txUrl(net: NetId, hash: string): string {
  const q = net === 'testnet' ? '?chainId=onyx-1' : '?chainId=gnoland-1';
  return `${NETWORKS[net].explorer}/transactions/details${q ? q + '&' : '?'}txhash=${encodeURIComponent(hash)}`;
}

/** "about 3 hours" / "about 40 minutes" / "about 20 seconds" for a number of blocks at a measured block time. */
export function blocksToWords(blocks: number, secondsPerBlock: number): string {
  const s = Math.max(0, Math.round(blocks * secondsPerBlock));
  if (s < 90) return `about ${Math.max(1, s)} second${s === 1 ? '' : 's'}`;
  const m = Math.round(s / 60);
  if (m < 90) return `about ${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.round(s / 360) / 10;
  return `about ${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)} hours`;
}

const KEY = 'coalmine.net';

export function loadNet(): NetId {
  try {
    const q = new URLSearchParams(location.search).get('net');
    if (q === 'mainnet' || q === 'testnet') return q;
    const s = localStorage.getItem(KEY);
    if (s === 'mainnet' || s === 'testnet') return s;
  } catch { /* no storage */ }
  return 'mainnet';
}

export function saveNet(n: NetId): void {
  try { localStorage.setItem(KEY, n); } catch { /* ignore */ }
}
