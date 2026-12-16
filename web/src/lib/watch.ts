/**
 * Watching an account for a seal, while the page is open. Pure logic: what is remembered, and when a new reading
 * counts as a change worth an alert. The page does the polling and the Notification.
 */
import type { NetId } from '../chain/networks';

export interface SealSnap {
  bound: boolean;
  rootSha: string;
  rootKec: string;
  final: boolean;
  finalHeight: number;
}

export interface WatchEntry {
  address: string;
  /** What the last reading said. null until the first reading, which is the baseline and never alerts. */
  snap: SealSnap | null;
}

export type Change = 'appeared' | 'changed';

export interface Verdict {
  next: SealSnap;
  change: Change | null;
}

export const GNO_ADDR = /^g1[0-9a-z]{38}$/;
export const WATCH_POLL_MS = 30_000;
const KEY = 'coalmine.watch.v1';

type Book = Partial<Record<NetId, WatchEntry[]>>;
export type WatchStore = Pick<Storage, 'getItem' | 'setItem'>;

function read(s: WatchStore): Book {
  try {
    const v = JSON.parse(s.getItem(KEY) ?? '{}') as Book;
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

export function loadWatched(s: WatchStore, net: NetId): WatchEntry[] {
  const list = read(s)[net];
  return Array.isArray(list) ? list.filter((e) => e && GNO_ADDR.test(e.address)) : [];
}

export function saveWatched(s: WatchStore, net: NetId, list: WatchEntry[]): void {
  const b = read(s);
  b[net] = list;
  try { s.setItem(KEY, JSON.stringify(b)); } catch { /* storage full or blocked: watching still works until the tab closes */ }
}

export function addWatched(list: WatchEntry[], address: string): WatchEntry[] {
  const a = address.trim();
  if (!GNO_ADDR.test(a) || list.some((e) => e.address === a)) return list;
  return [...list, { address: a, snap: null }];
}

export function removeWatched(list: WatchEntry[], address: string): WatchEntry[] {
  return list.filter((e) => e.address !== address);
}

/** First reading: remember it. Later readings: a seal that was not there before is "appeared", other roots are "changed". */
export function evaluate(prev: SealSnap | null, cur: SealSnap): Verdict {
  if (!prev) return { next: cur, change: null };
  if (!prev.bound && cur.bound) return { next: cur, change: 'appeared' };
  if (prev.bound && cur.bound && (prev.rootSha !== cur.rootSha || prev.rootKec !== cur.rootKec)) return { next: cur, change: 'changed' };
  return { next: cur, change: null };
}

export function alertText(address: string, change: Change): { title: string; body: string } {
  const who = `${address.slice(0, 8)}...${address.slice(-5)}`;
  return change === 'appeared'
    ? { title: 'A seal appeared on a watched account', body: `${who} was sealed. If you did not do it, open Someone sealed my account and take it back before the seal is final.` }
    : { title: 'The seal on a watched account changed', body: `${who} now has different roots than before. If you did not do it, act before the seal is final.` };
}

/** The repository folder that holds the phone-alert tool. */
export const WATCH_TOOL_URL = 'https://github.com/mohamedwael201193/coalmine/tree/main/tools/watch';

/** A random ntfy topic: 32 lowercase letters and digits, from crypto randomness. Anyone who knows the name can read it. */
export function randomTopic(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const limit = 252; // 7 * 36: bytes at or above this are skipped so every character is equally likely
  let out = '';
  while (out.length < 32) for (const b of rand(48)) if (b < limit && out.length < 32) out += alphabet[b % 36];
  return `coalmine-${out}`;
}

/** What to set in the user's own GitHub fork so the workflow watches this account. */
export function alertSetup(address: string, net: NetId, topic: string): { subscribeUrl: string; variables: string; secret: string; command: string } {
  const watchNet = net === 'mainnet' ? 'mainnet' : 'onyx';
  return {
    subscribeUrl: `https://ntfy.sh/${topic}`,
    variables: `COALMINE_ADDR=${address}\nCOALMINE_NET=${watchNet}`,
    secret: `NTFY_TOPIC=${topic}`,
    command: `node tools/watch/watch.mjs --addr ${address} --net ${watchNet} --ntfy ${topic}`,
  };
}
