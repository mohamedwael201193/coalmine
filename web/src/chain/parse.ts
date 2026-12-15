/**
 * Parsers for the Render output of the v3 Coalmine realms, written against the exact formats in
 * gno/p/coalcore3/render.gno and gno/r/coalqrc, gno/r/coaltipjar:
 *   vault Render("ai")              JSON overview (preferred for the overview, the Hall and the published key)
 *   vault Render("ai/account/<a>")  JSON account, with the coalqrc seal under "seal"
 *   vault Render("thieves")         markdown table  | # | kind | block | caller | to | amount | verdict |   (newest first)
 *   coalqrc Render("ai")            JSON registry totals
 *   coalqrc Render("rescues")       markdown table  | # | block | account | proof | SHA-256 root | commit | replaced |  (newest first)
 *   coalqrc Render("account/<a>")   markdown seal table
 *   coaltipjar Render("") / ("account/<a>")
 *   canary Render("ai")             JSON
 * The markdown overview and account pages are parsed as a fallback only. A field that cannot be read
 * is left undefined (never invented), and the UI then says "not in render".
 * List parsers return rows OLDEST FIRST (the realm renders newest first); the UI reverses for display.
 */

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
  outflows?: number;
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
  /** Which call produced the row: "attempt" (a published-key signature) or "request" (a refused curve-key Request). */
  source?: 'attempt' | 'request';
  /** Target account; the markdown table shortens it ("g1abcdef…123456"), the JSON has it in full. */
  account?: string;
  /** Where the caller wanted the coins sent. */
  to?: string;
  amountUgnot?: bigint;
  tx?: string;
}

export interface Rescue {
  seq?: number;
  account?: string;
  height?: number;
  /** Proof kind: "xpub" or "ancestor". */
  status: string;
  by?: string;
  /** SHA-256 Merkle root, shortened by the realm ("abcdef12…123456"). */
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

export interface PendingOutflow {
  id: number;
  to: string;
  amountUgnot: bigint;
  reqHeight: number;
  settleHeight: number;
}

/** A coalqrc seal as a vault account sees it (Render("ai/account/<a>").account.seal). */
export interface Binding {
  kind: string;
  rootSha: string;
  rootKec: string;
  final: boolean;
  bindHeight: number;
  finalHeight: number;
  leavesUsed?: number;
}

export interface AccountView {
  address: string;
  exists?: boolean;
  balanceUgnot?: bigint;
  pendingUgnot?: bigint;
  pending?: number;
  /** Waiting Request outflows (JSON only). */
  pendingList?: PendingOutflow[];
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
    ov.outflows = num(t?.outflows);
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
  [ov.accounts, ov.published] = triple(kvFind(kv, /^accounts \/ published/), 2);
  ov.thieves = num(kvFind(kv, /^hall of thieves entries$/));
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
        const k = str(e.kind);
        return {
          seq: num(e.seq), caller, height: num(e.height), reason, kind: verdictKind(reason), account: str(e.target), to: str(e.to), amountUgnot: big(e.amount),
          source: k === 'attempt' || k === 'request' ? k : undefined,
        };
      })
      .filter((x): x is Thief => !!x)
      .reverse();
  }
  // | # | kind | block | caller | to | amount | verdict |   (caller and to are shortened "g1abcdef…123456")
  return tableRows(text)
    .filter((c) => c.length >= 7 && /^(attempt|request)$/.test(c[1]))
    .map((c): Thief => ({
      seq: Number(c[0]),
      source: c[1] as 'attempt' | 'request',
      height: /^\d+$/.test(c[2]) ? Number(c[2]) : undefined,
      caller: c[3],
      to: c[4],
      amountUgnot: ugnotFromText(c[5]),
      reason: c.slice(6).join(' | ') || 'recorded',
      kind: verdictKind(c.slice(6).join(' | ')),
    }))
    .reverse();
}

// ---------- rescues

/** coalqrc Render("rescues") rows (seal events), oldest first. */
export function parseRescues(text: string): Rescue[] {
  // | # | block | account | proof | SHA-256 root | commit | replaced |   account = [short](...:account/<full>)
  return tableRows(text)
    .filter((c) => c.length >= 7)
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
    view.pendingList = arr(a.pending).map((o) => ({
      id: num(o.id) ?? 0, to: str(o.to) ?? '', amountUgnot: big(o.amount) ?? 0n, reqHeight: num(o.req_height) ?? 0, settleHeight: num(o.settle_height) ?? 0,
    })).filter((o) => o.id > 0);
    view.attempts = num(a.attempts);
    view.refusedValid = num(a.refused_valid);
    const b = obj(a.seal);
    view.bound = b ? true : a.seal === null ? false : undefined;
    if (b) {
      view.binding = {
        kind: str(b.kind) ?? '', rootSha: str(b.root_sha256) ?? '', rootKec: str(b.root_keccak256) ?? '', final: b.final === true,
        bindHeight: num(b.height) ?? 0, finalHeight: num(b.final_height) ?? 0, leavesUsed: num(b.leaves_used),
      };
      view.leavesUsed = num(b.leaves_used);
    }
    view.published = publishedFromAccountJson(a);
    return view;
  }
  const kv = kvLines(text);
  view.exists = /^# Account/m.test(text) ? !/No record for this address/.test(text) : undefined;
  view.balanceUgnot = ugnotFromText(kvFind(kv, /^free balance$/));
  const pend = kvFind(kv, /^pending outflows$/);
  view.pendingUgnot = ugnotFromText(pend);
  view.pending = pend ? num((pend.match(/\((\d+)\)/) ?? [])[1]) : undefined;
  const bind = kvFind(kv, /^seal \(coalqrc\)$/);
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

// ---------- coalqrc registry

export interface QrcOverview {
  network?: string;
  chainId?: string;
  height?: number;
  D2?: number;
  N?: number;
  leaves?: number;
  sealed?: number;
  commits?: number;
  sealEvents?: number;
  leavesUsed?: number;
  raw: string;
}

/** coalqrc Render("ai") JSON, with the markdown overview as a fallback. */
export function parseQrcOverview(text: string, ai?: string): QrcOverview {
  const out: QrcOverview = { raw: text };
  const j = ai ? tryJson(ai) : null;
  if (j && !Array.isArray(j)) {
    out.network = str(j.network);
    out.chainId = str(j.chain_id);
    out.height = num(j.height);
    const p = obj(j.params);
    out.D2 = num(p?.D2); out.N = num(p?.N); out.leaves = num(p?.leaves);
    const t = obj(j.totals);
    out.sealed = num(t?.sealed); out.commits = num(t?.commits); out.sealEvents = num(t?.seal_events); out.leavesUsed = num(t?.leaves_used);
    return out;
  }
  const kv = kvLines(text);
  out.network = (text.match(/network \*\*([^*]+)\*\*/) ?? [])[1];
  out.height = num((text.match(/block (\d+) \(LIVE\)/) ?? [])[1]);
  out.sealed = num(kvFind(kv, /^sealed accounts/));
  [out.commits, out.sealEvents] = triple(kvFind(kv, /^commits \/ seal events$/), 2);
  out.leavesUsed = num(kvFind(kv, /^lamport leaves burned/));
  out.D2 = num((kvFind(kv, /^dispute window d2$/) ?? '').split(' ')[0]);
  out.N = num((kvFind(kv, /^commit age n$/) ?? '').split(' ')[0]);
  return out;
}

export interface QrcSeal {
  address: string;
  bound: boolean;
  kind?: string;
  final?: boolean;
  finalHeight?: number;
  rootSha?: string;
  rootKec?: string;
  commitHeight?: number;
  bindHeight?: number;
  sentBy?: string;
  overrides?: number;
  leavesUsed?: number;
  raw: string;
}

/** coalqrc Render("account/<a>"): "Not sealed." or the seal table. */
export function parseQrcAccount(address: string, text: string): QrcSeal {
  const out: QrcSeal = { address, bound: false, raw: text };
  if (/^Not sealed\./m.test(text)) return out;
  const kv = kvLines(text);
  const seal = kvFind(kv, /^seal$/);
  if (!seal) return out;
  out.bound = true;
  out.kind = (seal.match(/^(\w+) proof/) ?? [])[1];
  out.final = /FINAL since block/.test(seal);
  out.finalHeight = num((seal.match(/(?:FINAL since|provisional until) block (\d+)/) ?? [])[1]);
  out.rootSha = (kvFind(kv, /^sha-256 root$/) ?? '').match(/[0-9a-f]{64}/)?.[0];
  out.rootKec = (kvFind(kv, /^keccak-256 root$/) ?? '').match(/[0-9a-f]{64}/)?.[0];
  [out.commitHeight, out.bindHeight] = triple(kvFind(kv, /^commit height \/ bind height$/), 2);
  out.sentBy = (kvFind(kv, /^sent by$/) ?? '').match(/g1[0-9a-z]{38}/)?.[0];
  out.overrides = num(kvFind(kv, /^overrides$/));
  out.leavesUsed = num(((kvFind(kv, /^leaves used$/) ?? '').match(/^(\d+)/) ?? [])[1]);
  return out;
}

export interface CommitInfo {
  found: boolean;
  height?: number;
  committer?: string;
  revealFrom?: number;
}

/** coalqrc Render("commit/<hex>"). */
export function parseCommit(text: string): CommitInfo {
  if (/^No commit/m.test(text)) return { found: false };
  const h = text.match(/first seen at block (\d+)/);
  if (!h) return { found: false };
  return {
    found: true,
    height: Number(h[1]),
    committer: (text.match(/from (g1[0-9a-z]{38})/) ?? [])[1],
    revealFrom: num((text.match(/reveal allowed from block (\d+)/) ?? [])[1]),
  };
}

// ---------- tip jar

export interface TipJar {
  height?: number;
  bankUgnot?: bigint;
  owedUgnot?: bigint;
  tippedUgnot?: bigint;
  withdrawnUgnot?: bigint;
  raw: string;
}

/** coaltipjar Render(""): "- bank: N ugnot, owed to jars: N ugnot, tipped all time: N ugnot, withdrawn all time: N ugnot". */
export function parseTipJar(text: string): TipJar {
  const g = (re: RegExp) => { const m = text.match(re); return m ? BigInt(m[1]) : undefined; };
  return {
    height: num((text.match(/Network block (\d+)/) ?? [])[1]),
    bankUgnot: g(/bank: (\d+) ugnot/),
    owedUgnot: g(/owed to jars: (\d+) ugnot/),
    tippedUgnot: g(/tipped all time: (\d+) ugnot/),
    withdrawnUgnot: g(/withdrawn all time: (\d+) ugnot/),
    raw: text,
  };
}

export interface TipJarAccount {
  address?: string;
  sealKind?: string;
  final?: boolean;
  sealed: boolean;
  waitingUgnot?: bigint;
  raw: string;
}

/** coaltipjar Render("account/<a>"): "Seal: <kind> seal, final|provisional | no seal in coalqrc. Waiting tips: N ugnot." */
export function parseTipJarAccount(text: string): TipJarAccount {
  const m = text.match(/Seal: (\w+) seal, (final|provisional)/);
  const w = text.match(/Waiting tips: (\d+) ugnot/);
  return {
    address: (text.match(/^# Tip jar of (g1[0-9a-z]{38})/m) ?? [])[1],
    sealed: !!m,
    sealKind: m?.[1],
    final: m ? m[2] === 'final' : undefined,
    waitingUgnot: w ? BigInt(w[1]) : undefined,
    raw: text,
  };
}
