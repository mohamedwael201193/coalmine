/**
 * Parsers for realm Render output. The realms are written in parallel with this app, so these are
 * deliberately tolerant: they accept the JSON of Render("ai") (preferred) and fall back to the
 * markdown of Render(""), Render("thieves"), Render("rescues"), Render("account/<addr>").
 * If a field cannot be found it is left undefined; the UI then shows the realm's own render text.
 */
import { GNO_ADDR_RE } from '../lib/format';

export interface Overview {
  instance?: string;
  tripped?: boolean;
  tripHeight?: number;
  totalUgnot?: bigint;
  accounts?: number;
  thieves?: number;
  rescues?: number;
  pending?: number;
  settleDelay?: number;
  raw: string;
}

export interface Thief {
  caller: string;
  height?: number;
  reason: string;
  kind: 'valid-key-refused' | 'bad-signature' | 'other';
  account?: string;
  tx?: string;
}

export interface Rescue {
  account?: string;
  height?: number;
  status: string;
  by?: string;
}

export interface PublishedKey {
  address?: string;
  pubHex?: string;
  privHex?: string;
}

export interface AccountView {
  address: string;
  balanceUgnot?: bigint;
  bound?: boolean;
  pending?: number;
  published?: PublishedKey;
  raw: string;
}

// ---------- helpers

type Json = Record<string, unknown>;

export function tryJson(text: string): Json | Json[] | null {
  const t = text.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) {
    // The realm may wrap JSON in a code fence.
    const m = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (!m) return null;
    return tryJson(m[1]);
  }
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' ? (v as Json | Json[]) : null;
  } catch {
    return null;
  }
}

function pick(o: Json | undefined, ...keys: string[]): unknown {
  if (!o) return undefined;
  const lower = new Map(Object.keys(o).map((k) => [k.toLowerCase().replace(/[_\s-]/g, ''), k]));
  for (const k of keys) {
    const real = lower.get(k.toLowerCase().replace(/[_\s-]/g, ''));
    if (real !== undefined && o[real] !== undefined && o[real] !== null) return o[real];
  }
  return undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = v.replace(/[, _]/g, '').match(/-?\d+(\.\d+)?/);
    if (m) return Number(m[0]);
  }
  return undefined;
}

function big(v: unknown): bigint | undefined {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
  if (typeof v === 'string') {
    const m = v.replace(/[, _]/g, '').match(/^-?\d+/);
    if (m) return BigInt(m[0]);
  }
  return undefined;
}

function bool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    if (/^(true|yes|tripped)$/i.test(v.trim())) return true;
    if (/^(false|no|not tripped|untripped|armed)$/i.test(v.trim())) return false;
  }
  return undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined;
}

/** "Label: value" lines in markdown (bullets, bold, tables of two columns). */
export function kvLines(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\*\*|__|`/g, '').trim();
    let m = line.match(/^[-*+]?\s*([A-Za-z][A-Za-z0-9 /()_-]{1,40}?)\s*:\s*(.+)$/);
    if (!m) m = line.match(/^\|\s*([A-Za-z][A-Za-z0-9 /()_-]{1,40}?)\s*\|\s*(.+?)\s*\|?$/);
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

function ugnotFromText(v: string | undefined): bigint | undefined {
  if (!v) return undefined;
  const m = v.replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*(ugnot|gnot)?/i);
  if (!m) return undefined;
  if (m[2]?.toLowerCase() === 'gnot') {
    const [w, f = ''] = m[1].split('.');
    return BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, '0').slice(0, 6));
  }
  return /^-?\d+$/.test(m[1]) ? BigInt(m[1]) : undefined;
}

// ---------- overview

export function parseOverview(text: string, ai?: string): Overview {
  const j = ai ? tryJson(ai) : tryJson(text);
  const o = j && !Array.isArray(j) ? j : undefined;
  const ov: Overview = { raw: text };
  if (o) {
    ov.instance = str(pick(o, 'instance', 'label', 'name', 'kind'));
    const trip = pick(o, 'tripped', 'isTripped');
    ov.tripped = bool(trip);
    ov.tripHeight = num(pick(o, 'tripHeight', 'trip_height'));
    if (ov.tripped === undefined && ov.tripHeight !== undefined) ov.tripped = ov.tripHeight > 0;
    ov.totalUgnot = big(pick(o, 'totalUgnot', 'total', 'balance', 'vaultBalance', 'bankBalance'));
    ov.accounts = num(pick(o, 'accounts', 'accountCount', 'numAccounts'));
    const th = pick(o, 'thieves', 'attempts', 'thiefCount', 'attemptCount');
    ov.thieves = Array.isArray(th) ? th.length : num(th);
    const rs = pick(o, 'rescues', 'rescueCount', 'bound');
    ov.rescues = Array.isArray(rs) ? rs.length : num(rs);
    ov.pending = num(pick(o, 'pending', 'pendingCount'));
    ov.settleDelay = num(pick(o, 'settleDelay', 'w', 'settleBlocks'));
    return ov;
  }
  const kv = kvLines(text);
  const inst = kvFind(kv, /^(instance|vault|label|mode)$/);
  ov.instance = inst ?? (/DRILL/.test(text) ? 'DRILL' : undefined);
  const tripH = kvFind(kv, /trip.?height/);
  ov.tripHeight = num(tripH);
  const tripped = kvFind(kv, /^(status|tripped|trip|trip status)$/);
  ov.tripped = bool(tripped) ?? (tripped ? /tripped/i.test(tripped) && !/not tripped|untripped/i.test(tripped) : undefined);
  if (ov.tripped === undefined && ov.tripHeight !== undefined) ov.tripped = ov.tripHeight > 0;
  ov.totalUgnot = ugnotFromText(kvFind(kv, /(total|vault balance|bank|held)/));
  ov.accounts = num(kvFind(kv, /accounts?/));
  ov.thieves = num(kvFind(kv, /(thieves|attempts)/));
  ov.rescues = num(kvFind(kv, /(rescues|bound)/));
  ov.pending = num(kvFind(kv, /pending/));
  ov.settleDelay = num(kvFind(kv, /(settle|\bw\b)/));
  return ov;
}

// ---------- hall of thieves

function kindOf(reason: string): Thief['kind'] {
  if (/valid.*(key|sig).*refus|refus.*valid|key holder refused|valid key/i.test(reason)) return 'valid-key-refused';
  if (/bad sig|invalid sig|bad signature/i.test(reason)) return 'bad-signature';
  return 'other';
}

const TX_RE = /\b[A-Za-z0-9+/_-]{43}=?\b/;

export function parseThieves(text: string, ai?: string): Thief[] {
  const j = ai ? tryJson(ai) : tryJson(text);
  const arr = Array.isArray(j) ? j : j ? (pick(j as Json, 'thieves', 'attempts', 'hall') as unknown) : undefined;
  if (Array.isArray(arr)) {
    const res: Thief[] = [];
    for (const e of arr as Json[]) {
      const caller = str(pick(e, 'caller', 'thief', 'by', 'address', 'addr'));
      if (!caller) continue;
      const reason = str(pick(e, 'reason', 'result', 'outcome', 'note')) ?? 'refused';
      res.push({
        caller,
        height: num(pick(e, 'height', 'block')),
        reason,
        kind: kindOf(reason),
        account: str(pick(e, 'account', 'target', 'victim')),
        tx: str(pick(e, 'tx', 'txHash', 'hash')),
      });
    }
    return res;
  }
  const out: Thief[] = [];
  for (const raw of text.split('\n')) {
    if (!GNO_ADDR_RE.test((raw.match(/g1[0-9a-z]{38}/) ?? [''])[0])) continue;
    if (/^\s*\|[\s:-]+\|/.test(raw)) continue;
    const addrs = raw.match(/g1[0-9a-z]{38}/g) ?? [];
    const cleaned = raw.replace(/[|*`]/g, ' ');
    const heightM = cleaned.match(/(?:height|block|#|@)\s*(\d{3,})|\b(\d{5,})\b/);
    const height = heightM ? Number(heightM[1] ?? heightM[2]) : undefined;
    let reason = cleaned;
    for (const a of addrs) reason = reason.replace(a, '');
    reason = reason.replace(/\b(height|block)\b\s*\d+/gi, '').replace(/\b\d{5,}\b/g, '').replace(/\s+/g, ' ').replace(/^[\s\-:,.]+|[\s\-:,.]+$/g, '');
    out.push({
      caller: addrs[0] as string,
      account: addrs[1] as string | undefined,
      height,
      reason: reason || 'refused',
      kind: kindOf(reason),
      tx: (raw.match(TX_RE) ?? [])[0],
    });
  }
  return out;
}

// ---------- rescues

export function parseRescues(text: string, ai?: string): Rescue[] {
  const j = ai ? tryJson(ai) : tryJson(text);
  const arr = Array.isArray(j) ? j : j ? (pick(j as Json, 'rescues', 'bound', 'claims') as unknown) : undefined;
  if (Array.isArray(arr)) {
    return (arr as Json[]).map((e) => ({
      account: str(pick(e, 'account', 'addr', 'address')),
      height: num(pick(e, 'height', 'block')),
      status: str(pick(e, 'status', 'state')) ?? 'bound',
      by: str(pick(e, 'by', 'caller', 'claimer')),
    }));
  }
  const out: Rescue[] = [];
  for (const raw of text.split('\n')) {
    const addrs = raw.match(/g1[0-9a-z]{38}/g);
    if (!addrs || /^\s*\|[\s:-]+\|/.test(raw)) continue;
    const h = raw.match(/\b(\d{5,})\b/);
    const status = /final/i.test(raw) ? 'final' : /provisional|dispute/i.test(raw) ? 'provisional' : /escalat/i.test(raw) ? 'escalated' : 'bound';
    out.push({ account: addrs[0], by: addrs[1], height: h ? Number(h[1]) : undefined, status });
  }
  return out;
}

// ---------- published drill key

export function parsePublished(text: string, ai?: string): PublishedKey | undefined {
  const j = ai ? tryJson(ai) : tryJson(text);
  if (j && !Array.isArray(j)) {
    const nested = (pick(j, 'published', 'drill', 'publishedAccount', 'key') as Json | undefined) ?? j;
    const priv = str(pick(nested, 'privateKey', 'privKey', 'priv', 'private'));
    const pub = str(pick(nested, 'publicKey', 'pubKey', 'pub', 'pubkey'));
    const address = str(pick(nested, 'address', 'addr', 'account'));
    if (priv || pub) return { privHex: clean64(priv), pubHex: clean66(pub), address };
  }
  const lines = text.split('\n');
  let priv: string | undefined;
  let pub: string | undefined;
  let address: string | undefined;
  for (const l of lines) {
    const s = l.replace(/[*`]/g, '');
    if (!priv && /priv/i.test(s)) priv = (s.match(/\b[0-9a-fA-F]{64}\b/) ?? [])[0];
    if (!pub && /pub/i.test(s)) pub = (s.match(/\b[0-9a-fA-F]{66}\b/) ?? [])[0];
    if (!address && /(account|address|addr)/i.test(s)) address = (s.match(/g1[0-9a-z]{38}/) ?? [])[0];
  }
  if (!priv && !pub) return undefined;
  return { privHex: priv?.toLowerCase(), pubHex: pub?.toLowerCase(), address };
}

function clean64(s?: string): string | undefined {
  const t = s?.replace(/^0x/i, '');
  return t && /^[0-9a-fA-F]{64}$/.test(t) ? t.toLowerCase() : undefined;
}
function clean66(s?: string): string | undefined {
  const t = s?.replace(/^0x/i, '');
  return t && /^[0-9a-fA-F]{66}$/.test(t) ? t.toLowerCase() : undefined;
}

// ---------- account page

export function parseAccount(address: string, text: string, ai?: string): AccountView {
  const view: AccountView = { address, raw: text };
  const j = ai ? tryJson(ai) : tryJson(text);
  if (j && !Array.isArray(j)) {
    view.balanceUgnot = big(pick(j, 'balance', 'balanceUgnot', 'ugnot'));
    view.bound = bool(pick(j, 'bound', 'isBound'));
    view.pending = num(pick(j, 'pending', 'pendingCount'));
    view.published = parsePublished('', JSON.stringify(j));
    return view;
  }
  const kv = kvLines(text);
  view.balanceUgnot = ugnotFromText(kvFind(kv, /balance/));
  const b = kvFind(kv, /^(bound|status|binding)$/);
  view.bound = b ? /bound|final|provisional/i.test(b) && !/unbound|not bound/i.test(b) : undefined;
  view.pending = num(kvFind(kv, /pending/));
  view.published = parsePublished(text);
  return view;
}
