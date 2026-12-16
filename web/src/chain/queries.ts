import { useQuery } from '@tanstack/react-query';
import snapshot from '../data/snapshot.json';
import { chainStatus, measureSecondsPerBlock, qeval, qrender, RealmNotDeployedError, type ChainStatus } from './rpc';
import { CHAIN_PARAMS, realmPath, type NetId, type RealmKey } from './networks';
import {
  parseCanary, parseSealAi, parseSealEvents, parseSealSender, parseVaultAccount, parseVaultAi,
  type CanaryView, type SealEvent, type SealOverview, type Thief, type VaultAccount, type VaultOverview,
} from './parse';
import { evalBool, evalValues, sealStateWith, type SealState } from '../engine/chain';
import { GNO_ADDR_RE } from '../lib/format';

export type Loaded<T> =
  | { state: 'ok'; data: T }
  | { state: 'not-deployed' };

async function guard<T>(fn: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { state: 'ok', data: await fn() };
  } catch (e) {
    if (e instanceof RealmNotDeployedError) return { state: 'not-deployed' };
    throw e;
  }
}

/** Render("ai") may not exist in a given realm build; absence is not an error. */
async function tryAi(net: NetId, pkg: string, path = 'ai'): Promise<string | undefined> {
  try { return await qrender(net, pkg, path); } catch (e) { if (e instanceof RealmNotDeployedError) throw e; return undefined; }
}

export const POLL_MS = 15_000;

export function useChainStatus(net: NetId) {
  const snap = snapshot.networks[net];
  return useQuery<ChainStatus>({
    queryKey: ['status', net],
    queryFn: ({ signal }) => chainStatus(net, signal),
    refetchInterval: POLL_MS,
    placeholderData: snap?.reachable
      ? { chainId: snap.chainId ?? '', height: snap.height ?? 0, blockTime: snap.blockTime ?? '' }
      : undefined,
  });
}

/** Seconds per block, measured from the chain; the network's usual value until the measurement arrives. */
export function useSecondsPerBlock(net: NetId): { seconds: number; measured: boolean } {
  const q = useQuery<number | undefined>({
    queryKey: ['spb', net],
    queryFn: ({ signal }) => measureSecondsPerBlock(net, signal),
    staleTime: 5 * 60_000,
    retry: 0,
  });
  return q.data ? { seconds: q.data, measured: true } : { seconds: CHAIN_PARAMS[net].secondsPerBlock, measured: false };
}

/** K, D2, W and N as the registry reports them, or the documented values while it is not deployed. */
export function useWindows(net: NetId) {
  const q = useSealOverview(net);
  const o = q.data?.state === 'ok' ? q.data.data : undefined;
  const d = CHAIN_PARAMS[net];
  return { K: o?.K ?? d.K, D2: o?.D2 ?? d.D2, W: o?.W ?? d.W, N: o?.N ?? d.N, live: o?.K !== undefined };
}

// ---- registry

export function useSealOverview(net: NetId) {
  return useQuery<Loaded<SealOverview>>({
    queryKey: ['seal-ai', net],
    queryFn: ({ signal }) => guard(async () => parseSealAi(await qrender(net, realmPath('seal'), 'ai', signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

/** The registry's own answer about one account: SealInfo, Roots, Epoch, LeafMask, NextLeaf. */
export function useSeal(net: NetId, address: string | null | undefined, fast = false) {
  return useQuery<Loaded<SealState>>({
    queryKey: ['seal', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(() => sealStateWith((e) => qeval(net, realmPath('seal'), e, signal), address!)),
    refetchInterval: fast ? 6_000 : POLL_MS,
    retry: 1,
  });
}

/** Who sent the seal that is on an account, from the registry's account page. */
export function useSealSender(net: NetId, address: string | null | undefined, enabled: boolean) {
  return useQuery<string | null>({
    queryKey: ['seal-sender', net, address],
    enabled: enabled && !!address && GNO_ADDR_RE.test(address),
    queryFn: async ({ signal }) => parseSealSender(await qrender(net, realmPath('seal'), `account/${address}`, signal)) ?? null,
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useSealEvents(net: NetId) {
  return useQuery<Loaded<SealEvent[]>>({
    queryKey: ['seal-events', net],
    queryFn: ({ signal }) => guard(async () => parseSealEvents(await qrender(net, realmPath('seal'), 'events', signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export interface CommitInfo { found: boolean; height?: number; revealFrom?: number; committer?: string }

export function useCommit(net: NetId, hHex: string | null) {
  return useQuery<Loaded<CommitInfo>>({
    queryKey: ['commit', net, hHex],
    enabled: !!hHex && /^[0-9a-f]{64}$/.test(hHex),
    queryFn: ({ signal }) => guard(async () => parseCommitPage(await qrender(net, realmPath('seal'), `commit/${hHex}`, signal))),
    refetchInterval: 6_000,
    retry: 1,
  });
}

/** `commit/<hex>` page: "first seen at block N ... reveal allowed from block M". */
export function parseCommitPage(md: string): CommitInfo {
  if (/No commit `/.test(md)) return { found: false };
  const h = /first seen at block (\d+)/.exec(md)?.[1];
  const r = /reveal allowed from block (\d+)/.exec(md)?.[1];
  const who = /from (g1[0-9a-z]{38})/.exec(md)?.[1];
  return h ? { found: true, height: Number(h), revealFrom: r ? Number(r) : Number(h) + 5, committer: who } : { found: false };
}

// ---- vault

export function useVaultOverview(net: NetId) {
  return useQuery<Loaded<VaultOverview>>({
    queryKey: ['vault-ai', net],
    queryFn: ({ signal }) => guard(async () => parseVaultAi(await qrender(net, realmPath('vault'), 'ai', signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useThieves(net: NetId) {
  return useQuery<Loaded<Thief[]>>({
    queryKey: ['thieves', net],
    queryFn: ({ signal }) => guard(async () => parseVaultAi(await qrender(net, realmPath('vault'), 'ai', signal)).recentThieves),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useVaultAccount(net: NetId, address: string | null | undefined, fast = false) {
  return useQuery<Loaded<VaultAccount>>({
    queryKey: ['vault-account', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(async () => parseVaultAccount(address!, await qrender(net, realmPath('vault'), `ai/account/${address}`, signal))),
    refetchInterval: fast ? 6_000 : POLL_MS,
    retry: 1,
  });
}

/** coaltips.BalanceOf(addr) in ugnot. */
export function useTipsBalance(net: NetId, address: string | null | undefined) {
  return useQuery<Loaded<bigint>>({
    queryKey: ['tips-balance', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(async () => BigInt(evalValues(await qeval(net, realmPath('tips'), `BalanceOf("${address}")`, signal))[0] ?? '0')),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

// ---- canary

export function useCanary(net: NetId) {
  return useQuery<Loaded<CanaryView>>({
    queryKey: ['canary', net],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath('canary');
        const [text, ai] = await Promise.all([qrender(net, pkg, '', signal), tryAi(net, pkg)]);
        return parseCanary(text, ai);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

/** Asks a realm's home page whether it exists on this network. */
export function useRealmPing(net: NetId, key: RealmKey) {
  return useQuery<Loaded<true>>({ queryKey: ['ping', key, net], queryFn: ({ signal }) => guard(async () => { await qrender(net, realmPath(key), '', signal); return true as const; }), refetchInterval: 30_000, retry: 1 });
}

/** How many of the five v4 realms answer on this network. `known` is true once each one has said yes or "not deployed". */
export function useDeployed(net: NetId) {
  const keys: RealmKey[] = ['seal', 'vault', 'tips', 'canary', 'keys'];
  const seal = useSealOverview(net);
  const vault = useVaultOverview(net);
  const tips = useRealmPing(net, 'tips');
  const kk = useRealmPing(net, 'keys');
  const canary = useCanary(net);
  const states: Record<RealmKey, 'ok' | 'not-deployed' | 'error' | 'loading'> = {
    seal: seal.data ? seal.data.state : seal.isError ? 'error' : 'loading',
    vault: vault.data ? vault.data.state : vault.isError ? 'error' : 'loading',
    tips: tips.data ? tips.data.state : tips.isError ? 'error' : 'loading',
    canary: canary.data ? canary.data.state : canary.isError ? 'error' : 'loading',
    keys: kk.data ? kk.data.state : kk.isError ? 'error' : 'loading',
  };
  const deployed = keys.filter((k) => states[k] === 'ok').length;
  return { states, deployed, total: keys.length, known: keys.every((k) => states[k] === 'ok' || states[k] === 'not-deployed') };
}

export function recordedStatus(net: NetId) {
  return snapshot.networks[net];
}

export { snapshot };

/**
 * coalseal.RootUsed(root): true when ANY account has ever been bound to this root (SHA-256 or Keccak-256, hex).
 * Checked before every one-time signature: a new root must read false, and the current roots must read true.
 */
export async function rootUsedOnChain(net: NetId, rootHex: string, signal?: AbortSignal): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(rootHex)) throw new Error('a root is 64 hex characters');
  return evalBool(await qeval(net, realmPath('seal'), `RootUsed("${rootHex}")`, signal));
}

// ---- coalkeys (gno/SPEC_KEYS.md)

export interface KeyBatch { n: number; entries: string; height: number; epoch: number; revoked: boolean }

/** coalkeys.BatchCount(addr), then Batch(addr, n) for the newest batches (at most 20 are read). */
export function useKeyBatches(net: NetId, address: string | null | undefined) {
  return useQuery<Loaded<{ count: number; batches: KeyBatch[] }>>({
    queryKey: ['key-batches', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(async () => {
      const q = (e: string) => qeval(net, realmPath('keys'), e, signal);
      const count = Number(evalValues(await q(`BatchCount("${address}")`))[0] ?? '0') || 0;
      const from = Math.max(1, count - 19);
      const ns = Array.from({ length: count - from + 1 }, (_, i) => from + i);
      const batches = await Promise.all(ns.map(async (n) => {
        const v = evalValues(await q(`Batch("${address}", ${n})`));
        return { n, entries: v[0] ?? '', height: Number(v[1] ?? 0), epoch: Number(v[2] ?? 0), revoked: v[3] === 'true' } as KeyBatch;
      }));
      return { count, batches: batches.reverse() };
    }),
    refetchInterval: 15_000,
    retry: 1,
  });
}
