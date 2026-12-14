/**
 * Parsers for the Render output of the Coalmine realms, written against the exact formats in
 * gno/r/BUILD_REPORT.md (gno/p/vaultcore/render.gno):
 *   Render("ai")               JSON overview (preferred for the overview and the published key)
 *   Render("ai/account/<a>")   JSON account
 *   Render("thieves")          markdown table  | # | block | caller | target | amount | verdict |   (newest first)
 *   Render("rescues")          markdown table  | # | block | account | proof | root | commit | replaced | voided |  (newest first)
 *   canary Render("ai")        JSON
 * The markdown overview and account pages are parsed as a fallback only. A field that cannot be read
 * is left undefined (never invented), and the UI then says "not in render".
 * List parsers return rows OLDEST FIRST (the realm renders newest first); the UI reverses for display.
 */
import { GNO_ADDR_RE } from '../lib/format';

export interface Overview {
  instance?: string;
  network?: string;
  chainId?: string;
  height?: number;
  tripped?: boolean;
  tripHeight?: number;
  tripSource?: string;
  /** Realm bank balance (banker, LIVE). */
  totalUgnot?: bigint;
  /** Owed to accounts (free + pending). */
  liabilitiesUgnot?: bigint;
  backed?: boolean;
  pendingUgnot?: bigint;
  paidOutUgnot?: bigint;
  accounts?: number;
  bound?: number;
  commits?: number;
  thieves?: number;
  rescues?: number;
  published?: number;
  settleDelay?: number;
  commitAge?: number;
  disputeWindow?: number;
  maxPending?: number;
  raw: string;
}

export interface Thief {
  seq?: number;
  caller: string;
  height?: number;
  /** The realm's verdict, e.g. "valid key, refused". */
  reason: string;
  kind: 'valid-key-refused' | 'bad-signature' | 'other';
  /** Target account; the markdown table shortens it ("g1abcdef…123456"), the JSON has it in full. */
  account?: string;
  amountUgnot?: bigint;
  tx?: string;
}

export interface Rescue {
  seq?: number;
  account?: string;
  height?: number;
  /** Proof kind: "xpub" or "ancestor" (what the realm calls the binding). */
  status: string;
  by?: string;
  root?: string;
  commitHeight?: number;
  replaced?: string;
  voided?: number;
}

export interface PublishedKey {
  address?: string;
  pubHex?: string;
  privHex?: string;
}

export interface Binding {
  kind: string;
  root: string;
  final: boolean;
  bindHeight: number;
  finalHeight: number;
  claimer?: string;
}

export interface AccountView {
  address: string;
  exists?: boolean;
  balanceUgnot?: bigint;
  pendingUgnot?: bigint;
  pending?: number;
  bound?: boolean;
  binding?: Binding;
  leavesUsed?: number;
  attempts?: number;
  refusedValid?: number;
  published?: PublishedKey;
  raw: string;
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

function triple(v: string | undefined, n: number): (number | undefined)[] {
  const parts = (v ?? '').split('/').map((s) => s.trim());
  return Array.from({ length: n }, (_, i) => (/^\d+$/.test(parts[i] ?? '') ? Number(parts[i]) : undefined));
}

/** Rows of a markdown table whose first cell is a number. Cells keep their raw text. */
function tableRows(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length >= 3 && /^\d+$/.test(cells[0])) rows.push(cells);
  }
  return rows;
}

// ---------- overview

export function parseOverview(text: string, ai?: string): Overview {
  const j = tryJson(ai ?? text);
  const o = j && !Array.isArray(j) ? j : undefined;
  const ov: Overview = { raw: text };
  if (o) {
    ov.instance = str(o.label);
    ov.network = str(o.network);
    ov.chainId = str(o.chain_id);
    ov.height = num(o.height);
    const trip = obj(o.trip);
    ov.tripped = bool(trip?.tripped);
    ov.tripHeight = num(trip?.height);
    ov.tripSource = str(trip?.source);
    const t = obj(o.totals);
    ov.totalUgnot = big(t?.bank_ugnot);
    ov.liabilitiesUgnot = big(t?.liabilities);
    ov.backed = bool(t?.backed);
    ov.pendingUgnot = big(t?.pending);
    ov.paidOutUgnot = big(t?.paid_out);
    ov.accounts = num(t?.accounts);
    ov.bound = num(t?.bound);
    ov.commits = num(t?.commits);
    ov.thieves = num(t?.thieves);
    ov.rescues = num(t?.rescues);
    ov.published = num(t?.published);
    const p = obj(o.params);
    ov.settleDelay = num(p?.W);
    ov.commitAge = num(p?.N);
    ov.disputeWindow = num(p?.D2);
    ov.maxPending = num(p?.max_pending);
    return ov;
  }
  // Markdown fallback: the exact rows written by renderHome.
  const kv = kvLines(text);
  ov.instance = (text.match(/\*\*(DRILL|PRODUCTION)\*\* vault/) ?? [])[1];
  ov.network = (text.match(/network \*\*([^*]+)\*\*/) ?? [])[1];
  ov.height = num((text.match(/block (\d+) \(LIVE\)/) ?? [])[1]);
  const trip = kvFind(kv, /^trip$/);
  if (trip) {
    ov.tripped = /^TRIPPED/.test(trip);
    const h = trip.match(/block (\d+)/);
    ov.tripHeight = ov.tripped && h ? Number(h[1]) : undefined;
  }
  ov.totalUgnot = ugnotFromText(kvFind(kv, /^bank balance/));
  ov.liabilitiesUgnot = ugnotFromText(kvFind(kv, /^owed to accounts/));
  const backed = kvFind(kv, /^fully backed$/);
  ov.backed = backed === undefined ? undefined : /^yes/i.test(backed);
  ov.pendingUgnot = ugnotFromText(kvFind(kv, /^pending outflows$/));
  ov.paidOutUgnot = ugnotFromText(kvFind(kv, /^paid out/));
  [ov.accounts, ov.bound, ov.published] = triple(kvFind(kv, /^accounts \/ bound/), 3);
  [ov.commits, ov.rescues, ov.thieves] = triple(kvFind(kv, /^commits \/ rescues/), 3);
  ov.settleDelay = num((text.match(/settle delay W = (\d+)/) ?? [])[1]);
  ov.commitAge = num((text.match(/commit age N = (\d+)/) ?? [])[1]);
  ov.disputeWindow = num((text.match(/dispute window D2 = (\d+)/) ?? [])[1]);
  return ov;
}

// ---------- hall of thieves

export function verdictKind(verdict: string): Thief['kind'] {
  if (/^valid key, refused/i.test(verdict)) return 'valid-key-refused';
  if (/^bad signature/i.test(verdict)) return 'bad-signature';
  return 'other';
}

/** Render("thieves") rows, oldest first. Also accepts the `recent_thieves` array of Render("ai"). */
export function parseThieves(text: string, ai?: string): Thief[] {
  const j = ai ? tryJson(ai) : undefined;
  const list = j && !Array.isArray(j) ? arr(j.recent_thieves) : [];
  if (list.length > 0) {
    return list
      .map((e): Thief | undefined => {
        const caller = str(e.caller);
        if (!caller) return undefined;
        const reason = str(e.verdict) ?? 'recorded';
        return { seq: num(e.seq), caller, height: num(e.height), reason, kind: verdictKind(reason), account: str(e.target), amountUgnot: big(e.amount) };
      })
      .filter((x): x is Thief => !!x)
      .reverse();
  }
  // | # | block | caller | target | amount | verdict |
  return tableRows(text)
    .filter((c) => c.length >= 6 && GNO_ADDR_RE.test(c[2]))
    .map((c): Thief => ({
      seq: Number(c[0]),
      height: /^\d+$/.test(c[1]) ? Number(c[1]) : undefined,
      caller: c[2],
      account: c[3],
      amountUgnot: ugnotFromText(c[4]),
      reason: c.slice(5).join(' | ') || 'recorded',
      kind: verdictKind(c.slice(5).join(' | ')),
    }))
    .reverse();
}

// ---------- rescues

/** Render("rescues") rows, oldest first. */
export function parseRescues(text: string, ai?: string): Rescue[] {
  const j = ai ? tryJson(ai) : undefined;
  const list = j && !Array.isArray(j) ? arr(j.recent_rescues) : [];
  if (list.length > 0) {
    return list
      .map((e): Rescue => ({
        seq: num(e.seq), account: str(e.addr), height: num(e.height), status: str(e.kind) ?? 'bound', by: str(e.claimer),
        root: str(e.root), commitHeight: num(e.commit_height), replaced: str(e.replaced_root) ? `${str(e.replaced_kind) ?? ''} ${str(e.replaced_root)}`.trim() : undefined, voided: num(e.voided),
      }))
      .reverse();
  }
  // | # | block | account | proof | root | commit | replaced | voided |   account = [short](...:account/<full>)
  return tableRows(text)
    .filter((c) => c.length >= 8)
    .map((c): Rescue => {
      const full = (c[2].match(/account\/(g1[0-9a-z]{38})/) ?? [])[1];
      const rep = c[6] === '-' ? undefined : c[6];
      return {
        seq: Number(c[0]),
        height: /^\d+$/.test(c[1]) ? Number(c[1]) : undefined,
        account: full ?? (c[2].match(/\[([^\]]+)\]/) ?? [])[1] ?? c[2],
        status: c[3],
        root: c[4].replace(/`/g, ''),
        commitHeight: /^\d+$/.test(c[5]) ? Number(c[5]) : undefined,
        replaced: rep,
        voided: /^\d+$/.test(c[7]) ? Number(c[7]) : undefined,
      };
    })
    .reverse();
}

// ---------- published drill key

function key64(s?: string): string | undefined {
  const t = s?.replace(/^0x/i, '');
  return t && /^[0-9a-fA-F]{64}$/.test(t) ? t.toLowerCase() : undefined;
}
function key66(s?: string): string | undefined {
  const t = s?.replace(/^0x/i, '');
  return t && /^[0-9a-fA-F]{66}$/.test(t) ? t.toLowerCase() : undefined;
}

function publishedFromAccountJson(a: Json | undefined): PublishedKey | undefined {
  if (!a || a.published !== true) return undefined;
  const priv = key64(str(a.priv));
  const pub = key66(str(a.pub));
  if (!priv && !pub) return undefined;
  return { address: str(a.addr), pubHex: pub, privHex: priv };
}

/**
 * The first published account with a private key. `ai` is Render("ai") (published_accounts[]) or
 * Render("ai/account/<a>"); `text` may be the markdown account page ("- public key: `..`").
 */
export function parsePublished(text: string, ai?: string): PublishedKey | undefined {
  const j = tryJson(ai ?? text);
  if (j && !Array.isArray(j)) {
    const fromList = arr(j.published_accounts).map(publishedFromAccountJson).find((x) => x?.privHex);
    if (fromList) return fromList;
    const single = publishedFromAccountJson(obj(j.account));
    if (single) return single;
  }
  let priv: string | undefined;
  let pub: string | undefined;
  for (const l of text.split('\n')) {
    const s = l.replace(/[*`]/g, '');
    if (!priv && /^\s*-?\s*private key:/i.test(s)) priv = key64((s.match(/\b[0-9a-fA-F]{64}\b/) ?? [])[0]);
    if (!pub && /^\s*-?\s*public key:/i.test(s)) pub = key66((s.match(/\b[0-9a-fA-F]{66}\b/) ?? [])[0]);
  }
  const address = (text.match(/^# Account (g1[0-9a-z]{38})/m) ?? [])[1];
  return priv || pub ? { privHex: priv, pubHex: pub, address } : undefined;
}

/** First published account address named in the markdown overview ("## Published keys" list). */
export function publishedAddressFromOverview(text: string): string | undefined {
  const sec = text.split(/^## Published keys/m)[1];
  return sec ? (sec.match(/g1[0-9a-z]{38}/) ?? [])[0] : undefined;
}

// ---------- account page

export function parseAccount(address: string, text: string, ai?: string): AccountView {
  const view: AccountView = { address, raw: text };
  const j = tryJson(ai ?? text);
  const a = j && !Array.isArray(j) ? obj(j.account) : undefined;
  if (a) {
    view.exists = bool(a.exists);
    view.balanceUgnot = big(a.balance);
    view.pendingUgnot = big(a.pending_sum);
    view.pending = arr(a.pending).length;
    view.leavesUsed = num(a.leaves_used);
    view.attempts = num(a.attempts);
    view.refusedValid = num(a.refused_valid);
    const b = obj(a.binding);
    view.bound = b ? true : a.binding === null ? false : undefined;
    if (b) view.binding = { kind: str(b.kind) ?? '', root: str(b.root) ?? '', final: b.final === true, bindHeight: num(b.bind_height) ?? 0, finalHeight: num(b.final_height) ?? 0, claimer: str(b.claimer) };
    view.published = publishedFromAccountJson(a);
    return view;
  }
  const kv = kvLines(text);
  view.exists = /^# Account/m.test(text) ? !/No record for this address/.test(text) : undefined;
  view.balanceUgnot = ugnotFromText(kvFind(kv, /^free balance$/));
  const pend = kvFind(kv, /^pending outflows$/);
  view.pendingUgnot = ugnotFromText(pend);
  view.pending = pend ? num((pend.match(/\((\d+)\)/) ?? [])[1]) : undefined;
  const bind = kvFind(kv, /^binding$/);
  view.bound = bind ? !/^none/i.test(bind) : undefined;
  view.published = parsePublished(text);
  return view;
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
