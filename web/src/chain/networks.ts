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
    chainId: 'onyx-1',
    gnoweb: 'https://onyx.testnets.gno.land',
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

export type RealmKey = 'vault' | 'drillvault' | 'canary' | 'qrc' | 'tipjar';

export const REALM_KEYS: RealmKey[] = ['qrc', 'vault', 'drillvault', 'canary', 'tipjar'];

/**
 * On-chain realm name per app key. v3 deploy (gno/BUILD_V3.md, gno/V3_LIVE_TEST.md):
 *   coalqrc     the seed-anchored Quantum Recovery Commit registry (Commit, Seal, Escalate, Authorize)
 *   coalmine3   production vault, coaldrill3 drill vault (published keys), coalcanary3 canary
 *   coaltipjar  a second consumer of coalqrc.Authorize
 */
export const REALM_NAME: Record<RealmKey, string> = {
  vault: 'coalmine3',
  drillvault: 'coaldrill3',
  canary: 'coalcanary3',
  qrc: 'coalqrc',
  tipjar: 'coaltipjar',
};

/** Human label for a realm key, as the pages name it. */
export const REALM_LABEL: Record<RealmKey, string> = {
  vault: 'coalmine3 (vault)',
  drillvault: 'coaldrill3 (drill vault)',
  canary: 'coalcanary3 (canary)',
  qrc: 'coalqrc (seal registry)',
  tipjar: 'coaltipjar (tip jar)',
};

/**
 * Per-chain windows, copied from gno/BUILD_V3.md ("Chain params"). The realms pick them from the chain id.
 *   W   settle delay of a curve-key Request, in blocks
 *   D2  how long a seal stays provisional (an earlier commit or an Escalate can still replace it)
 *   N   minimum commit age before Seal or Escalate
 */
export const CHAIN_PARAMS: Record<NetId, { W: number; D2: number; N: number }> = {
  testnet: { W: 30, D2: 20, N: 5 },
  mainnet: { W: 1200, D2: 1200, N: 5 },
};

/**
 * Mainnet stays "pending" until the main session records the mainnet deploy in gno/MAINNET.md and this flag
 * is flipped (VITE_MAINNET_LIVE=1). Until then the app never sends a mainnet transaction.
 */
export const MAINNET_LIVE: boolean = env.VITE_MAINNET_LIVE === '1';

export function netLive(net: NetId): boolean {
  return net === 'testnet' || MAINNET_LIVE;
}

export function realmPath(key: RealmKey): string {
  return `gno.land/r/${NAMESPACE}/${REALM_NAME[key]}`;
}

export function realmSourceUrl(net: NetId, key: RealmKey): string {
  return `${NETWORKS[net].gnoweb}/r/${NAMESPACE}/${REALM_NAME[key]}$source`;
}

export function realmUrl(net: NetId, key: RealmKey, render = ''): string {
  return `${NETWORKS[net].gnoweb}/r/${NAMESPACE}/${REALM_NAME[key]}${render ? ':' + render : ''}`;
}

export function txUrl(net: NetId, hash: string): string {
  const q = net === 'testnet' ? '?chainId=onyx-1' : '';
  return `${NETWORKS[net].explorer}/transactions/details${q ? q + '&' : '?'}txhash=${encodeURIComponent(hash)}`;
}

const KEY = 'coalmine.net';

export function loadNet(): NetId {
  try {
    const q = new URLSearchParams(location.search).get('net');
    if (q === 'mainnet' || q === 'testnet') return q;
    const s = localStorage.getItem(KEY);
    if (s === 'mainnet' || s === 'testnet') return s;
  } catch { /* no storage */ }
  return 'testnet';
}

export function saveNet(n: NetId): void {
  try { localStorage.setItem(KEY, n); } catch { /* ignore */ }
}
