import { z } from 'zod';
import { b64ToUtf8, utf8ToB64 } from '../lib/hex';
import { NETWORKS, type NetId } from './networks';

export class RealmNotDeployedError extends Error {
  constructor(public pkgPath: string) {
    super(`realm not deployed yet: ${pkgPath}`);
    this.name = 'RealmNotDeployedError';
  }
}

export class RpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RpcError';
  }
}

const abciEnvelope = z.object({
  result: z
    .object({
      response: z.object({
        ResponseBase: z.object({
          Error: z.unknown().nullish(),
          Data: z.string().nullish(),
          Log: z.string().nullish(),
        }),
      }),
    })
    .optional(),
  error: z.object({ message: z.string().optional(), data: z.unknown().optional() }).optional(),
});

async function post(net: NetId, method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(NETWORKS[net].rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal,
  });
  if (!res.ok) throw new RpcError(`RPC HTTP ${res.status}`);
  return res.json();
}

/** Pure: decode an abci_query JSON body. Throws RealmNotDeployedError / RpcError. */
export function decodeAbci(body: unknown, pkgPath: string): string {
  const parsed = abciEnvelope.safeParse(body);
  if (!parsed.success) throw new RpcError('unexpected RPC response shape');
  if (parsed.data.error) throw new RpcError(parsed.data.error.message ?? 'RPC error');
  const base = parsed.data.result?.response.ResponseBase;
  if (!base) throw new RpcError('empty RPC response');
  if (base.Error) {
    const log = base.Log ?? '';
    if (/package not found|InvalidPkgPathError|invalid package path/i.test(log + JSON.stringify(base.Error))) {
      throw new RealmNotDeployedError(pkgPath);
    }
    throw new RpcError(log.split('\n').find((l) => l.trim().startsWith('Msg') || l.includes('Data:')) ?? log.slice(0, 300) ?? 'query failed');
  }
  return b64ToUtf8(base.Data ?? '');
}

/** True for the node's answer when a package does not exist (any realm that is not deployed yet). */
export const isNotDeployedText = (s: string): boolean => /package not found|InvalidPkgPathError|invalid package path|unknown import path|not found.*package/i.test(s);

export async function qrender(net: NetId, pkgPath: string, renderPath = '', signal?: AbortSignal): Promise<string> {
  const body = await post(net, 'abci_query', { path: 'vm/qrender', data: utf8ToB64(`${pkgPath}:${renderPath}`) }, signal);
  return decodeAbci(body, pkgPath);
}

export async function qeval(net: NetId, pkgPath: string, expr: string, signal?: AbortSignal): Promise<string> {
  const body = await post(net, 'abci_query', { path: 'vm/qeval', data: utf8ToB64(`${pkgPath}.${expr}`) }, signal);
  return decodeAbci(body, pkgPath);
}

const statusSchema = z.object({
  result: z.object({
    node_info: z.object({ network: z.string() }),
    sync_info: z.object({ latest_block_height: z.string(), latest_block_time: z.string() }),
  }),
});

export interface ChainStatus {
  chainId: string;
  height: number;
  blockTime: string;
}

export function decodeStatus(body: unknown): ChainStatus {
  const p = statusSchema.safeParse(body);
  if (!p.success) throw new RpcError('unexpected status response');
  const r = p.data.result;
  return { chainId: r.node_info.network, height: Number(r.sync_info.latest_block_height), blockTime: r.sync_info.latest_block_time };
}

export async function chainStatus(net: NetId, signal?: AbortSignal): Promise<ChainStatus> {
  return decodeStatus(await post(net, 'status', {}, signal));
}

/**
 * Measured block time: the time between the latest block and the one 200 blocks earlier, in seconds per block.
 * undefined when the node cannot answer or the clocks make no sense.
 */
export async function measureSecondsPerBlock(net: NetId, signal?: AbortSignal): Promise<number | undefined> {
  const st = await chainStatus(net, signal);
  const back = Math.min(200, st.height - 1);
  if (back < 10) return undefined;
  const body = (await post(net, 'block', { height: String(st.height - back) }, signal)) as { result?: { block?: { header?: { time?: string } } } };
  const t0 = Date.parse(body.result?.block?.header?.time ?? '');
  const t1 = Date.parse(st.blockTime);
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return undefined;
  const s = (t1 - t0) / 1000 / back;
  return s > 0.2 && s < 60 ? s : undefined;
}

/** Hex hash (as Adena returns it) to the base64 the tx RPC wants. */
export function hexToB64(hex: string): string {
  const clean = hex.replace(/^0x/i, '');
  const bytes = clean.match(/../g)?.map((x) => parseInt(x, 16)) ?? [];
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * Block height of a committed tx, read from the node. Adena's DoContract answer does not always carry the height,
 * so the receipt looks it up by hash. Retries briefly because the tx index can lag the commit by a block.
 */
export async function txHeight(net: NetId, hash: string, tries = 5, signal?: AbortSignal): Promise<string | undefined> {
  const h = /^[0-9a-f]+$/i.test(hash.replace(/^0x/i, '')) ? hexToB64(hash) : hash;
  for (let i = 0; i < tries; i++) {
    try {
      const body = (await post(net, 'tx', { hash: h }, signal)) as { result?: { height?: string } };
      const ht = body?.result?.height;
      if (ht && /^\d+$/.test(ht)) return ht;
    } catch { /* not indexed yet */ }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return undefined;
}
