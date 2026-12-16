/**
 * Readers for what the v4 realms print: the `ai` JSON pages first, with qeval for single values (see queries.ts).
 * A page that has a field this build does not know shows "Not shown by this build" instead of a made-up value.
 */

export interface Thief {
  seq?: number;
  height?: number;
  caller: string;
  to?: string;
  amountUgnot?: bigint;
  /** The vault's own words, e.g. "valid key, refused: account sealed". */
  verdict: string;
  /** sealed (final), provisional, tripped or other */
  kind: 'sealed' | 'provisional' | 'tripped' | 'other';
  msgHash?: string;
}

export interface Outflow {
  id: number;
  kind: string;
  from: string;
  to: string;
  amountUgnot: bigint;
  reqHeight: number;
  settleHeight: number;
  status: string;
  reason: string;
  closedHeight: number;
  leaf: number;
}

export interface SealJson {
  kind: string;
  final: boolean;
  bindHeight: number;
  finalHeight: number;
  rootSha: string;
  rootKec: string;
  leavesUsed: number;
  epoch: number;
}

export interface VaultOverview {
  chainId?: string;
  height?: number;
  tripped?: boolean;
  tripHeight?: number;
  W?: number;
  K?: number;
  D2?: number;
  bankUgnot?: bigint;
  liabilitiesUgnot?: bigint;
  backed?: boolean;
  accounts?: number;
  outflows?: number;
  thieves?: number;
  paidOutUgnot?: bigint;
  pendingUgnot?: bigint;
  recentThieves: Thief[];
  recentOutflows: Outflow[];
  raw: string;
}

export interface VaultAccount {
  address: string;
  exists: boolean;
  balanceUgnot: bigint;
  pendingUgnot: bigint;
  depositedUgnot: bigint;
  settledUgnot: bigint;
  spentUgnot: bigint;
  refused: number;
  seal: SealJson | null;
  pending: Outflow[];
  raw: string;
}

export interface SealOverview {
  chainId?: string;
  height?: number;
  K?: number;
  D2?: number;
  W?: number;
  N?: number;
  sealed?: number;
  commits?: number;
  events?: number;
  rotations?: number;
  leavesUsed?: number;
  raw: string;
}

export interface SealEvent {
  seq: number;
  height: number;
  address: string;
  kind: string;
  rootShort: string;
  commitHeight: number;
  replaced: string;
}

export interface CanaryView {
  address?: string;
  pubHex?: string;
  escrowUgnot?: bigint;
  fundedUgnot?: bigint;
  funders?: number;
  demonstrated?: boolean;
  tripHeight?: number;
  singer?: string;
  paidOutUgnot?: bigint;
  recipe?: string;
  raw: string;
}

// ---------- helpers

type Json = Record<string, unknown>;

export function tryJson(text: string): Json | Json[] | null {
  const t = text.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) {
    const m = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    return m ? tryJson(m[1]) : null;
  }
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' ? (v as Json | Json[]) : null;
  } catch {
    return null;
  }
}

function obj(v: unknown): Json | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : undefined;
}
function arr(v: unknown): Json[] {
  return Array.isArray(v) ? v.filter((x): x is Json => !!obj(x)) : [];
}
function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return undefined;
}
function big(v: unknown): bigint | undefined {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) return BigInt(v.trim());
  return undefined;
}
function bool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

/** "Label: value" lines and 2-column table rows in markdown. */
export function kvLines(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\*\*|__|`/g, '').trim();
    let m = line.match(/^[-*+]?\s*([A-Za-z][A-Za-z0-9 /()_-]{1,40}?)\s*:\s*(.+)$/);
    if (!m) m = line.match(/^\|\s*([A-Za-z][A-Za-z0-9 /(),+_-]{1,50}?)\s*\|\s*(.+?)\s*\|?$/);
    if (m) {
      const k = m[1].trim().toLowerCase();
      if (!out.has(k)) out.set(k, m[2].trim());
    }
  }
  return out;
}

function kvFind(kv: Map<string, string>, re: RegExp): string | undefined {
  for (const [k, v] of kv) if (re.test(k)) return v;
  return undefined;
}

/** "1.5 GNOT" (the realm's gnot() output) or "1500000 ugnot" to ugnot. */
export function ugnotFromText(v: string | undefined): bigint | undefined {
  if (!v) return undefined;
  const m = v.replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*(ugnot|gnot)?/i);
  if (!m) return undefined;
  if (m[2]?.toLowerCase() === 'gnot') {
    const neg = m[1].startsWith('-');
    const [w, f = ''] = m[1].replace('-', '').split('.');
    const val = BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, '0').slice(0, 6));
    return neg ? -val : val;
  }
  return /^-?\d+$/.test(m[1]) ? BigInt(m[1]) : undefined;
}

// ---------- vault (coalvault Render "ai", "ai/account/<addr>")

export function thiefKind(verdict: string): Thief['kind'] {
  if (/not final|provisional/i.test(verdict)) return 'provisional';
  if (/sealed/i.test(verdict)) return 'sealed';
  if (/tripped/i.test(verdict)) return 'tripped';
  return 'other';
}

function toThief(t: Json): Thief | undefined {
  const caller = str(t.caller);
  if (!caller) return undefined;
  const verdict = str(t.verdict) ?? '';
  return { seq: num(t.seq), height: num(t.height), caller, to: str(t.to), amountUgnot: big(t.amount), verdict, kind: thiefKind(verdict), msgHash: str(t.msg_hash) };
}

function toOutflow(o: Json): Outflow {
  return {
    id: num(o.id) ?? 0, kind: str(o.kind) ?? '', from: str(o.from) ?? '', to: str(o.to) ?? '', amountUgnot: big(o.amount) ?? 0n,
    reqHeight: num(o.req_height) ?? 0, settleHeight: num(o.settle_height) ?? 0, status: str(o.status) ?? '', reason: str(o.reason) ?? '',
    closedHeight: num(o.closed_height) ?? 0, leaf: num(o.leaf) ?? 0,
  };
}

export function parseVaultAi(ai: string): VaultOverview {
  const out: VaultOverview = { recentThieves: [], recentOutflows: [], raw: ai };
  const j = tryJson(ai);
  if (!j || Array.isArray(j)) return out;
  const trip = obj(j.trip), params = obj(j.params), t = obj(j.totals);
  out.chainId = str(j.chain_id);
  out.height = num(j.height);
  out.tripped = bool(trip?.tripped);
  out.tripHeight = num(trip?.height);
  out.W = num(params?.W); out.K = num(params?.K); out.D2 = num(params?.D2);
  out.bankUgnot = big(t?.bank_ugnot);
  out.liabilitiesUgnot = big(t?.liabilities);
  out.backed = bool(t?.backed);
  out.accounts = num(t?.accounts);
  out.outflows = num(t?.outflows);
  out.thieves = num(t?.thieves);
  out.paidOutUgnot = big(t?.paid_out);
  out.pendingUgnot = big(t?.pending);
  out.recentThieves = arr(j.recent_thieves).map(toThief).filter((x): x is Thief => !!x);
  out.recentOutflows = arr(j.recent_outflows).map(toOutflow);
  return out;
}

export function parseThievesAi(ai: string): Thief[] {
  return parseVaultAi(ai).recentThieves;
}

function toSeal(s: Json | undefined): SealJson | null {
  if (!s) return null;
  return {
    kind: str(s.kind) ?? '', final: s.final === true, bindHeight: num(s.bind_height) ?? 0, finalHeight: num(s.final_height) ?? 0,
    rootSha: str(s.root_sha256) ?? '', rootKec: str(s.root_keccak256) ?? '', leavesUsed: num(s.leaves_used) ?? 0, epoch: num(s.epoch) ?? 0,
  };
}

export function parseVaultAccount(address: string, ai: string): VaultAccount {
  const empty: VaultAccount = { address, exists: false, balanceUgnot: 0n, pendingUgnot: 0n, depositedUgnot: 0n, settledUgnot: 0n, spentUgnot: 0n, refused: 0, seal: null, pending: [], raw: ai };
  const j = tryJson(ai);
  const a = j && !Array.isArray(j) ? obj(j.account) : undefined;
  if (!a) return empty;
  return {
    address, exists: a.exists === true, balanceUgnot: big(a.balance) ?? 0n, pendingUgnot: big(a.pending_sum) ?? 0n, depositedUgnot: big(a.deposited) ?? 0n,
    settledUgnot: big(a.settled) ?? 0n, spentUgnot: big(a.spent) ?? 0n, refused: num(a.refused_requests) ?? 0, seal: toSeal(obj(a.seal)),
    pending: arr(a.pending).map(toOutflow), raw: ai,
  };
}

// ---------- registry (coalseal Render "ai", "events", "account/<addr>")

export function parseSealAi(ai: string): SealOverview {
  const out: SealOverview = { raw: ai };
  const j = tryJson(ai);
  if (!j || Array.isArray(j)) return out;
  const p = obj(j.params), t = obj(j.totals);
  out.chainId = str(j.chain_id);
  out.height = num(j.height);
  out.K = num(p?.K); out.D2 = num(p?.D2); out.W = num(p?.W); out.N = num(p?.N);
  out.sealed = num(t?.sealed); out.commits = num(t?.commits); out.events = num(t?.events); out.rotations = num(t?.rotations); out.leavesUsed = num(t?.leaves_used);
  return out;
}

/** Rows of the `events` page: `| # | block | [short](/r/.../coalseal:account/g1...) | kind | `root` | commit | replaced |`. */
export function parseSealEvents(md: string): SealEvent[] {
  const rows: SealEvent[] = [];
  for (const line of md.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.length < 7 || !/^\d+$/.test(cells[0])) continue;
    const addr = /account\/(g1[0-9a-z]{38})/.exec(cells[2])?.[1];
    if (!addr) continue;
    rows.push({
      seq: Number(cells[0]), height: Number(cells[1]), address: addr, kind: cells[3], rootShort: cells[4].replace(/`/g, ''),
      commitHeight: Number(cells[5]) || 0, replaced: cells[6] === '-' ? '' : cells[6],
    });
  }
  return rows;
}

/** Who sent the seal that is on an account ("Sent by" row of the registry's account page). */
export function parseSealSender(md: string): string | undefined {
  return /\|\s*Sent by\s*\|\s*(g1[0-9a-z]{38})/.exec(md)?.[1];
}

// ---------- canary

export function parseCanary(text: string, ai?: string): CanaryView {
  const out: CanaryView = { raw: text };
  const j = tryJson(ai ?? text);
  if (j && !Array.isArray(j)) {
    const s1 = obj(j.s1);
    out.address = str(s1?.addr);
    out.pubHex = str(s1?.pub);
    out.recipe = str(s1?.recipe);
    out.escrowUgnot = big(j.escrow_ugnot);
    out.fundedUgnot = big(j.total_funded_ugnot);
    out.funders = num(j.funders);
    out.demonstrated = bool(j.demonstrated);
    out.tripHeight = num(j.trip_height);
    out.singer = str(j.singer);
    out.paidOutUgnot = big(j.paid_out_ugnot);
    return out;
  }
  const kv = kvLines(text);
  out.address = (kvFind(kv, /^address$/) ?? '').match(/g1[0-9a-z]{38}/)?.[0];
  out.pubHex = kvFind(kv, /^public key$/);
  out.escrowUgnot = ugnotFromText(kvFind(kv, /^escrow$/));
  out.demonstrated = /^> SUNG at block/m.test(text) ? true : /Silent\./.test(text) ? false : undefined;
  return out;
}
