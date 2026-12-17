/**
 * Minimal tm2 JSON-RPC client for the engine: status, account, qeval/qrender, simulate and broadcast.
 * Takes the RPC URL as an argument, so the same code serves the site, the practice run and tests.
 * (Port of the rpcClient in tools/rescue/send.go, plus simulation.)
 */
import { decodeSimulate, txHash } from './gnotx';

export class RpcFailure extends Error {
  constructor(message: string, public kind: 'network' | 'node' | 'check' | 'deliver' = 'node', public log = '') {
    super(message);
    this.name = 'RpcFailure';
  }
}

const b64ToBytes = (s: string): Uint8Array => {
  const bin = atob(s);
  const o = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
  return o;
};
const bytesToB64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

async function call<T = any>(rpc: string, method: string, params: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new RpcFailure(`Could not reach the node (${new URL(rpc).host}). Check your connection and try again.`, 'network');
  }
  let env: any;
  try { env = await res.json(); } catch { throw new RpcFailure(`The node answered with something unreadable (HTTP ${res.status}).`); }
  if (env.error) throw new RpcFailure(`${env.error.message ?? 'RPC error'} ${env.error.data ?? ''}`.trim());
  return env.result as T;
}

export interface Status { chainId: string; height: number; time: string }

export async function status(rpc: string, signal?: AbortSignal): Promise<Status> {
  const r = await call(rpc, 'status', {}, signal);
  return { chainId: r.node_info.network, height: Number(r.sync_info.latest_block_height), time: r.sync_info.latest_block_time };
}

async function abci(rpc: string, path: string, data: Uint8Array, signal?: AbortSignal) {
  const r = await call(rpc, 'abci_query', { path, data: bytesToB64(data) }, signal);
  const rb = r.response?.ResponseBase ?? {};
  if (rb.Error) throw new RpcFailure(String(rb.Log ?? 'query failed').split('\n')[0].slice(0, 300) || 'query failed');
  return { base: rb, value: r.response?.Value as string | undefined };
}

const dataText = (b: { Data?: string }) => (b.Data ? new TextDecoder().decode(b64ToBytes(b.Data)) : '');

export interface AccountInfo { exists: boolean; accountNumber: number; sequence: number; ugnot: bigint }

export async function account(rpc: string, addr: string, signal?: AbortSignal): Promise<AccountInfo> {
  const { base } = await abci(rpc, `auth/accounts/${addr}`, new Uint8Array(), signal);
  const t = dataText(base);
  if (!t || t === 'null') return { exists: false, accountNumber: 0, sequence: 0, ugnot: 0n };
  let j: any;
  try { j = JSON.parse(t); } catch { throw new RpcFailure('The node returned an account that cannot be read.'); }
  const a = j.BaseAccount ?? j;
  const m = /(\d+)ugnot/.exec(String(a.coins ?? ''));
  return { exists: true, accountNumber: Number(a.account_number ?? 0), sequence: Number(a.sequence ?? 0), ugnot: m ? BigInt(m[1]) : 0n };
}

export async function balance(rpc: string, addr: string, signal?: AbortSignal): Promise<bigint> {
  return (await account(rpc, addr, signal)).ugnot;
}

/** vm/qeval: the printed value of a Gno expression in a realm, e.g. `(true bool)`. */
export async function qeval(rpc: string, pkg: string, expr: string, signal?: AbortSignal): Promise<string> {
  const { base } = await abci(rpc, 'vm/qeval', new TextEncoder().encode(`${pkg}.${expr}`), signal);
  return dataText(base);
}

export async function qrender(rpc: string, pkg: string, path: string, signal?: AbortSignal): Promise<string> {
  const { base } = await abci(rpc, 'vm/qrender', new TextEncoder().encode(`${pkg}:${path}`), signal);
  return dataText(base);
}

/** Unwrap `("text" string)` as printed by qeval. */
export function evalString(t: string): string {
  const m = /^\("([\s\S]*)" string\)$/.exec(t.trim());
  if (!m) return t;
  try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; }
}
export const evalBool = (t: string): boolean => t.trim().startsWith('(true');

export interface Simulation { gasUsed: number; failed: boolean; log: string }

/** Runs a signed tx on the node without committing it (`.app/simulate`), so fees come from measured gas. */
export async function simulate(rpc: string, signedTx: Uint8Array, signal?: AbortSignal): Promise<Simulation> {
  const { value } = await abci(rpc, '.app/simulate', signedTx, signal);
  if (!value) throw new RpcFailure('The node returned no simulation result.');
  const d = decodeSimulate(b64ToBytes(value));
  return { gasUsed: d.gasUsed, failed: d.failed, log: d.log };
}

/** Gas to request after a simulation: measured use plus 20 percent and a small floor. */
export function gasFromSimulation(used: number): number {
  return Math.max(Math.ceil(used * 1.2), used + 2_000_000);
}

export interface TxResult {
  /** base64, as explorers show it */
  hash: string;
  height: number;
  gasUsed: number;
  gasWanted: number;
  /** Return data of the realm call, as text (e.g. `("void" string)`). */
  data: string;
}

/**
 * broadcast_tx_commit. Resolves once the tx is in a block and ran OK. Throws RpcFailure: kind 'check' when the node
 * refused it before a block (nothing landed, the sequence did not move) and 'deliver' when it landed and failed
 * (gas and fee were spent, the sequence moved).
 */
export async function broadcast(rpc: string, signedTx: Uint8Array, signal?: AbortSignal): Promise<TxResult> {
  const r = await call(rpc, 'broadcast_tx_commit', { tx: bytesToB64(signedTx) }, signal);
  const bad = (e: unknown) => e !== undefined && e !== null;
  const hash = (r.hash && typeof r.hash === 'string' ? r.hash : txHash(signedTx).b64);
  if (bad(r.check_tx?.ResponseBase?.Error)) throw new RpcFailure(`The chain refused the transaction: ${String(r.check_tx.ResponseBase.Log ?? '').split('\n')[0].slice(0, 300)}`, 'check', r.check_tx.ResponseBase.Log ?? '');
  if (bad(r.deliver_tx?.ResponseBase?.Error)) throw new RpcFailure(`The transaction landed in block ${r.height} but failed: ${String(r.deliver_tx.ResponseBase.Log ?? '').split('\n')[0].slice(0, 300)}`, 'deliver', r.deliver_tx.ResponseBase.Log ?? '');
  return {
    hash, height: Number(r.height), gasUsed: Number(r.deliver_tx?.GasUsed ?? 0), gasWanted: Number(r.deliver_tx?.GasWanted ?? 0),
    data: dataText(r.deliver_tx?.ResponseBase ?? {}),
  };
}

/** Polls until the chain reaches `height`. Reports each poll so the page can show honest progress. */
export async function waitForHeight(rpc: string, height: number, onTick?: (now: number) => void, signal?: AbortSignal, everyMs = 1500): Promise<number> {
  for (;;) {
    const s = await status(rpc, signal);
    onTick?.(s.height);
    if (s.height >= height) return s.height;
    await new Promise<void>((res, rej) => {
      const t = setTimeout(res, everyMs);
      signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('aborted', 'AbortError')); }, { once: true });
    });
  }
}

/**
 * Values printed by vm/qeval for a call that returns several values, one per line: `("key" string)`, `(12 int64)`,
 * `(false bool)`. Strings come back unquoted; numbers and booleans as their text.
 */
export function evalValues(t: string): string[] {
  const out: string[] = [];
  for (const raw of t.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // An empty string is printed without quotes: ( string).
    if (/^\(\s*string\)$/.test(line)) { out.push(''); continue; }
    const s = /^\("([\s\S]*)" string\)$/.exec(line);
    if (s) { try { out.push(JSON.parse(`"${s[1]}"`)); } catch { out.push(s[1]); } continue; }
    const n = /^\((-?\d+)(?: [a-z0-9]+)?\)$/.exec(line);
    if (n) { out.push(n[1]); continue; }
    const b = /^\((true|false)(?: bool)?\)$/.exec(line);
    if (b) { out.push(b[1]); continue; }
    out.push(line);
  }
  return out;
}

/** The registry's own answer about one account (coalseal.SealInfo, Roots, Epoch, LeafMask, NextLeaf). */
export interface SealState {
  bound: boolean;
  kind: string;
  bindHeight: number;
  finalHeight: number;
  final: boolean;
  rootSha: string;
  rootKec: string;
  epoch: number;
  /** Bit i set = one-time key i is used. */
  leafMask: bigint;
  /** Lowest unused key, -1 when none or not sealed. */
  nextLeaf: number;
}

export const sealState = (rpc: string, sealPath: string, addr: string, signal?: AbortSignal): Promise<SealState> =>
  sealStateWith((e) => qeval(rpc, sealPath, e, signal), addr);

/** Same as sealState, with any qeval function (the app passes one that knows about "not deployed"). */
export async function sealStateWith(q: (expr: string) => Promise<string>, addr: string): Promise<SealState> {
  const [info, roots, epoch, mask, next] = await Promise.all([
    q(`SealInfo("${addr}")`), q(`Roots("${addr}")`), q(`Epoch("${addr}")`), q(`LeafMask("${addr}")`), q(`NextLeaf("${addr}")`),
  ]);
  const i = evalValues(info), r = evalValues(roots);
  // A seal always has a known kind and a bind height above 0. Anything else (empty kind, block 0) is "not sealed".
  const rawKind = (i[0] ?? '').trim();
  const bound = /^(key|xpub|ancestor)$/.test(rawKind) && Number(i[1] ?? 0) > 0;
  const kind = bound ? rawKind : '';
  return {
    bound, kind, bindHeight: Number(i[1] ?? 0), finalHeight: Number(i[2] ?? 0), final: i[3] === 'true',
    rootSha: bound ? r[0] ?? '' : '', rootKec: bound ? r[1] ?? '' : '', epoch: Number(evalValues(epoch)[0] ?? 0), leafMask: BigInt(evalValues(mask)[0] ?? '0'),
    nextLeaf: Number(evalValues(next)[0] ?? -1),
  };
}

/** Indices of the one-time keys the chain already burned, from the registry's LeafMask. */
export const usedFromMask = (mask: bigint): number[] => Array.from({ length: 64 }, (_, i) => i).filter((i) => ((mask >> BigInt(i)) & 1n) === 1n);

/** A committed tx looked up by its base64 hash (for recovering after a reload). null when the node does not know it. */
export async function txByHash(rpcUrl: string, hashB64: string, signal?: AbortSignal): Promise<{ height: number; gasUsed: number; gasWanted: number; failed: boolean } | null> {
  try {
    const r = await call(rpcUrl, 'tx', { hash: hashB64 }, signal);
    if (!r?.height) return null;
    const rb = r.tx_result?.ResponseBase ?? {};
    return { height: Number(r.height), gasUsed: Number(r.tx_result?.GasUsed ?? 0), gasWanted: Number(r.tx_result?.GasWanted ?? 0), failed: !!rb.Error };
  } catch { return null; }
}
