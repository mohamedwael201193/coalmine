import { useQuery } from '@tanstack/react-query';
import snapshot from '../data/snapshot.json';
import { chainStatus, qrender, RealmNotDeployedError, type ChainStatus } from './rpc';
import { realmPath, type NetId, type RealmKey } from './networks';
import {
  parseAccount, parseCanary, parseOverview, parsePublished, parseRescues, parseThieves, publishedAddressFromOverview,
  type AccountView, type CanaryView, type Overview, type PublishedKey, type Rescue, type Thief,
} from './parse';
import { liveArtefact, specArtefact, type ArtefactBytes } from '../lib/artefact';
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
async function tryAi(net: NetId, pkg: string): Promise<string | undefined> {
  try { return await qrender(net, pkg, 'ai'); } catch { return undefined; }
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

export function useOverview(net: NetId, realm: RealmKey) {
  return useQuery<Loaded<Overview>>({
    queryKey: ['overview', net, realm],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const [text, ai] = await Promise.all([qrender(net, pkg, '', signal), tryAi(net, pkg)]);
        return parseOverview(text, ai);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useThieves(net: NetId, realm: RealmKey) {
  return useQuery<Loaded<Thief[]>>({
    queryKey: ['thieves', net, realm],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const text = await qrender(net, pkg, 'thieves', signal);
        return parseThieves(text);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useRescues(net: NetId, realm: RealmKey) {
  return useQuery<Loaded<Rescue[]>>({
    queryKey: ['rescues', net, realm],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const text = await qrender(net, pkg, 'rescues', signal);
        return parseRescues(text);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useAccount(net: NetId, realm: RealmKey, address: string | null) {
  return useQuery<Loaded<AccountView>>({
    queryKey: ['account', net, realm, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const [text, ai] = await Promise.all([qrender(net, pkg, `account/${address}`, signal), qrender(net, pkg, `ai/account/${address}`, signal).catch(() => undefined)]);
        return parseAccount(address!, text, ai);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export interface DrillKey {
  published: PublishedKey;
  raw: string;
}

/**
 * The first published drill account that shows its private key. Reads Render("ai") (published_accounts[]);
 * if that is unavailable, reads the markdown overview, finds the first address under "Published keys",
 * then that account's markdown page ("- private key: `...`"). Returns null when no key is published.
 */
export async function readDrillKey(net: NetId, signal?: AbortSignal): Promise<DrillKey | null> {
  const pkg = realmPath('drillvault');
  const [text, ai] = await Promise.all([qrender(net, pkg, '', signal), tryAi(net, pkg)]);
  let published = parsePublished(text, ai);
  let raw = text;
  if (!published?.privHex) {
    const addr = publishedAddressFromOverview(text);
    if (addr) {
      const page = await qrender(net, pkg, `account/${addr}`, signal);
      const p = parsePublished(page);
      if (p) { published = { ...p, address: p.address ?? addr }; raw = page; }
    }
  }
  if (!published || !published.privHex) return null;
  return { published, raw };
}

export function useDrillKey(net: NetId) {
  return useQuery<Loaded<DrillKey | null>>({
    queryKey: ['drillkey', net],
    queryFn: ({ signal }) => guard(() => readDrillKey(net, signal)),
    refetchInterval: 60_000,
    retry: 1,
  });
}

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

/** Bytes for the hero picture: live drill key if the realm answers, otherwise labelled spec bytes. */
export function useArtefact(net: NetId): ArtefactBytes {
  const q = useDrillKey(net);
  const d = q.data;
  if (d?.state === 'ok' && d.data?.published.privHex && d.data.published.pubHex) {
    try { return liveArtefact(d.data.published.privHex, d.data.published.pubHex); } catch { /* fall through */ }
  }
  return specArtefact();
}

export function recordedStatus(net: NetId) {
  return snapshot.networks[net];
}

export { snapshot };
