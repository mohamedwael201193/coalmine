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

export type RealmKey = 'vault' | 'drillvault' | 'canary';

export const REALM_KEYS: RealmKey[] = ['vault', 'drillvault', 'canary'];

/**
 * On-chain realm name per app key. v2 deploy (gno/DEPLOY_V2.md): the v1 paths
 * vault/drillvault/canary are stuck parked on Onyx, so the realms live at
 * coalmine (production), coaldrill (drill) and coalcanary.
 */
export const REALM_NAME: Record<RealmKey, string> = {
  vault: 'coalmine',
  drillvault: 'coaldrill',
  canary: 'coalcanary',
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
