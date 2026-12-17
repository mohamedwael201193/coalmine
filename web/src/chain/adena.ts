import { NETWORKS, realmPath, type NetId } from './networks';
import { gasFeeFor, type CallSpec } from './calls';

interface AdenaResponse<T = unknown> {
  code: number;
  status: string;
  type?: string;
  message?: string;
  data?: T;
}

interface AdenaApi {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<{ address: string; chainId?: string; name?: string }>>;
  GetNetwork?(): Promise<AdenaResponse<{ chainId?: string; chainName?: string } | string>>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  DoContract(req: unknown): Promise<AdenaResponse<{ hash?: string; height?: string }>>;
}

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

export function hasAdena(): boolean {
  return typeof window !== 'undefined' && !!window.adena;
}

/** The chain Adena is on right now, or null when Adena is missing or does not say. Read-only, never opens a popup. */
export async function adenaChainId(): Promise<string | null> {
  const a = window.adena;
  if (!a) return null;
  try {
    if (typeof a.GetNetwork === 'function') {
      const n = await a.GetNetwork();
      const id = typeof n.data === 'string' ? n.data : n.data?.chainId;
      if (id) return id;
    }
    const acc = await a.GetAccount();
    return acc.data?.chainId ?? null;
  } catch { return null; }
}

export interface WalletSession {
  address: string;
  chainId?: string;
}

export async function connectAdena(net: NetId): Promise<WalletSession> {
  const a = window.adena;
  if (!a) throw new Error('Adena wallet not found. Install the Adena extension and reload.');
  const est = await a.AddEstablish('Coalmine');
  if (est.code !== 0 && est.status !== 'success' && !/already/i.test(est.message ?? '')) {
    throw new Error(est.message ?? 'Adena refused the connection');
  }
  const acc = await a.GetAccount();
  if (!acc.data?.address) throw new Error(acc.message ?? 'Adena did not return an account');
  const want = NETWORKS[net].chainId;
  if (acc.data.chainId && acc.data.chainId !== want) {
    try { await a.SwitchNetwork(want); } catch { /* user may switch manually; checked again before signing */ }
  }
  const again = await a.GetAccount();
  return { address: again.data?.address ?? acc.data.address, chainId: again.data?.chainId ?? acc.data.chainId };
}

/** Silent: returns the account only when this site is already established in Adena. */
export async function restoreAdena(net: NetId): Promise<WalletSession | null> {
  const a = window.adena;
  if (!a) return null;
  const acc = await a.GetAccount();
  if (!acc.data?.address) return null;
  const want = NETWORKS[net].chainId;
  return { address: acc.data.address, chainId: acc.data.chainId ?? want };
}

/**
 * Bounds a silent restore: resolves with the wallet's answer, or with null when it fails or has not answered
 * after `ms`. A wallet that never answers cannot keep the page in "Checking your wallet".
 */
export function restoreWithin(p: Promise<WalletSession | null>, ms: number): Promise<WalletSession | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((r) => resolve(r), () => resolve(null)).finally(() => clearTimeout(t));
  });
}

export interface CallResult {
  hash?: string;
  height?: string;
  message?: string;
}

/** A plain GNOT transfer signed in Adena (used only to fund a small one-off fee-paying key, with the leftover returned). */
export async function doSend(net: NetId, session: WalletSession, to: string, ugnot: bigint): Promise<CallResult> {
  const a = window.adena;
  if (!a) throw new Error('Adena wallet not found');
  const want = NETWORKS[net].chainId;
  if (session.chainId && session.chainId !== want) {
    throw new Error(`Adena is on ${session.chainId}; this page is on ${want}. Switch network in Adena, then reconnect.`);
  }
  const gasWanted = 2_000_000;
  const res = await a.DoContract({
    messages: [{ type: '/bank.MsgSend', value: { from_address: session.address, to_address: to, amount: `${ugnot.toString()}ugnot` } }],
    gasFee: gasFeeFor(gasWanted),
    gasWanted,
  });
  if (res.code !== 0 && res.status !== 'success') throw new Error(res.message ?? `Adena returned ${res.status}`);
  return { hash: res.data?.hash, height: res.data?.height, message: res.message };
}

export async function doCall(net: NetId, session: WalletSession, spec: CallSpec): Promise<CallResult> {
  const a = window.adena;
  if (!a) throw new Error('Adena wallet not found');
  const want = NETWORKS[net].chainId;
  if (session.chainId && session.chainId !== want) {
    throw new Error(`Adena is on ${session.chainId}; this page is on ${want}. Switch network in Adena, then reconnect.`);
  }
  const res = await a.DoContract({
    messages: [
      {
        type: '/vm.m_call',
        value: {
          caller: session.address,
          send: spec.sendUgnot ? `${spec.sendUgnot.toString()}ugnot` : '',
          pkg_path: realmPath(spec.realm),
          func: spec.func,
          args: spec.args,
        },
      },
    ],
    gasFee: gasFeeFor(spec.gasWanted),
    gasWanted: spec.gasWanted,
  });
  if (res.code !== 0 && res.status !== 'success') {
    throw new Error(res.message ?? `Adena returned ${res.status}`);
  }
  return { hash: res.data?.hash, height: res.data?.height, message: res.message };
}
