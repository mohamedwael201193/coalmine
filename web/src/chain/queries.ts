import { useQuery } from '@tanstack/react-query';
import snapshot from '../data/snapshot.json';
import { chainStatus, qrender, RealmNotDeployedError, type ChainStatus } from './rpc';
import { DRILL_NET, realmNet, realmPath, type NetId, type RealmKey } from './networks';
import {
  parseAccount, parseCanary, parseCommit, parseOverview, parsePublished, parseQrcAccount, parseQrcOverview, parseRescues, parseThieves,
  parseTipJar, parseTipJarAccount, publishedAddressFromOverview,
  type AccountView, type CanaryView, type CommitInfo, type Overview, type PublishedKey, type QrcOverview, type QrcSeal, type Rescue, type Thief,
  type TipJar, type TipJarAccount,
} from './parse';
import { chooseArtefact, type ArtefactBytes } from '../lib/artefact';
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
  const n = realmNet(realm, net);
  return useQuery<Loaded<Overview>>({
    queryKey: ['overview', n, realm],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const [text, ai] = await Promise.all([qrender(n, pkg, '', signal), tryAi(n, pkg)]);
        return parseOverview(text, ai);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useThieves(net: NetId, realm: RealmKey) {
  const n = realmNet(realm, net);
  return useQuery<Loaded<Thief[]>>({
    queryKey: ['thieves', n, realm],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        // Render("ai") carries recent_thieves with full addresses; the markdown table is the fallback.
        const ai = await tryAi(n, pkg);
        if (ai && /"recent_thieves"/.test(ai)) return parseThieves('', ai);
        return parseThieves(await qrender(n, pkg, 'thieves', signal));
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

/** Seal events from coalqrc Render("rescues"). In v3 the seals live in the registry, not in each vault. */
export function useRescues(net: NetId) {
  return useQuery<Loaded<Rescue[]>>({
    queryKey: ['rescues', net],
    queryFn: ({ signal }) =>
      guard(async () => parseRescues(await qrender(net, realmPath('qrc'), 'rescues', signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useAccount(net: NetId, realm: RealmKey, address: string | null) {
  const n = realmNet(realm, net);
  return useQuery<Loaded<AccountView>>({
    queryKey: ['account', n, realm, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath(realm);
        const [text, ai] = await Promise.all([qrender(n, pkg, `account/${address}`, signal), qrender(n, pkg, `ai/account/${address}`, signal).catch(() => undefined)]);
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
 * Always read from Onyx testnet: the drill is testnet only.
 */
export async function readDrillKey(signal?: AbortSignal): Promise<DrillKey | null> {
  const net = DRILL_NET;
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

/** The drill key, read from Onyx testnet whatever network the switch shows. */
export function useDrillKey() {
  return useQuery<Loaded<DrillKey | null>>({
    queryKey: ['drillkey', DRILL_NET],
    queryFn: ({ signal }) => guard(() => readDrillKey(signal)),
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

/**
 * Bytes for the hero picture. `null` while the drill key is being read; the live key when the realm answers;
 * otherwise the recorded test vector (the read failed or the realm shows no key).
 */
export function useArtefact(): ArtefactBytes | null {
  const q = useDrillKey();
  const d = q.data;
  const p = d?.state === 'ok' ? d.data?.published : undefined;
  return chooseArtefact({
    pending: q.isPending,
    live: p?.privHex && p.pubHex ? { privHex: p.privHex, pubHex: p.pubHex } : null,
  });
}

export function useQrcOverview(net: NetId) {
  return useQuery<Loaded<QrcOverview>>({
    queryKey: ['qrc', net],
    queryFn: ({ signal }) =>
      guard(async () => {
        const pkg = realmPath('qrc');
        const [text, ai] = await Promise.all([qrender(net, pkg, '', signal), tryAi(net, pkg)]);
        return parseQrcOverview(text, ai);
      }),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useQrcSeal(net: NetId, address: string | null | undefined) {
  return useQuery<Loaded<QrcSeal>>({
    queryKey: ['qrcseal', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(async () => parseQrcAccount(address!, await qrender(net, realmPath('qrc'), `account/${address}`, signal))),
    refetchInterval: 6_000,
    retry: 1,
  });
}

export function useCommitInfo(net: NetId, hHex: string | null) {
  return useQuery<Loaded<CommitInfo>>({
    queryKey: ['commit', net, hHex],
    enabled: !!hHex && /^[0-9a-f]{64}$/.test(hHex),
    queryFn: ({ signal }) => guard(async () => parseCommit(await qrender(net, realmPath('qrc'), `commit/${hHex}`, signal))),
    refetchInterval: 6_000,
    retry: 1,
  });
}

export function useTipJar(net: NetId) {
  return useQuery<Loaded<TipJar>>({
    queryKey: ['tipjar', net],
    queryFn: ({ signal }) => guard(async () => parseTipJar(await qrender(net, realmPath('tipjar'), '', signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function useTipJarAccount(net: NetId, address: string | null | undefined) {
  return useQuery<Loaded<TipJarAccount>>({
    queryKey: ['tipjaracct', net, address],
    enabled: !!address && GNO_ADDR_RE.test(address),
    queryFn: ({ signal }) => guard(async () => parseTipJarAccount(await qrender(net, realmPath('tipjar'), `account/${address}`, signal))),
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function recordedStatus(net: NetId) {
  return snapshot.networks[net];
}

export { snapshot };
