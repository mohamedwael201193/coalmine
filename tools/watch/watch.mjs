#!/usr/bin/env node
// Coalmine watch: reads one account's seal state from the chain and tells you, in plain English, when it changes.
// Node 18+, no dependencies. It only reads the chain and can post to ntfy.sh. It never signs or sends anything on chain.
//
//   node tools/watch/watch.mjs --addr g1... [--net mainnet|onyx] [--ntfy <topic>] [--state <file>]
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const NS = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const NETS = {
  mainnet: { rpc: 'https://rpc.gno.land:443', label: 'mainnet (gnoland-1)' },
  onyx: { rpc: 'https://rpc.onyx.testnets.gno.land:443', label: 'testnet (onyx-1)' },
};
const SITE = 'https://coalmine-drab.vercel.app';
const GNO_ADDR = /^g1[0-9a-z]{38}$/;
const SOON_BLOCKS = 4320; // warn when a provisional seal has about 6 hours left (at ~5 s a block)

export function parseArgs(argv) {
  const o = { net: 'mainnet' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${a} needs a value`); return x; };
    if (a === '--addr') o.addr = v();
    else if (a === '--net') o.net = v();
    else if (a === '--ntfy') o.ntfy = v();
    else if (a === '--state') o.state = v();
    else throw new Error(`unknown option ${a}`);
  }
  if (!o.addr || !GNO_ADDR.test(o.addr)) throw new Error('--addr must be a gno address (g1 followed by 38 characters)');
  if (!NETS[o.net]) throw new Error('--net must be mainnet or onyx');
  if (o.ntfy && !/^[A-Za-z0-9_-]{6,64}$/.test(o.ntfy)) throw new Error('--ntfy topic may only use letters, digits, - and _ (6 to 64 characters)');
  o.state ||= `coalmine-watch-${o.addr.slice(0, 10)}-${o.net}.json`;
  return o;
}

async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} answered HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}

async function abci(url, path, data) {
  const res = await rpc(url, 'abci_query', { path, data: Buffer.from(data).toString('base64') });
  const b = res.response.ResponseBase;
  if (b.Error) throw new Error(`query failed: ${(b.Log || JSON.stringify(b.Error)).split('\n')[0].slice(0, 200)}`);
  return Buffer.from(b.Data || '', 'base64').toString('utf8');
}

/** Values of a qeval answer such as `("xpub" string)\n(2321952 int64)\n(true bool)`. */
export function evalValues(t) {
  const out = [];
  for (const raw of t.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if ((m = /^\("([\s\S]*)" string\)$/.exec(line))) out.push(m[1]);
    else if ((m = /^\((-?\d+)(?: [a-z0-9]+)?\)$/.exec(line))) out.push(m[1]);
    else if ((m = /^\((true|false)(?: bool)?\)$/.exec(line))) out.push(m[1]);
    else out.push(line);
  }
  return out;
}

async function secondsPerBlock(url, height) {
  try {
    const back = Math.min(200, height - 1);
    const [a, b] = await Promise.all([rpc(url, 'block', { height: String(height - back) }), rpc(url, 'block', { height: String(height) })]);
    const s = (Date.parse(b.block.header.time) - Date.parse(a.block.header.time)) / 1000 / back;
    return s > 0.2 && s < 60 ? s : 5;
  } catch { return 5; }
}

/** One reading of the account: the seal (coalseal) plus the vault's view (coalvault: refused requests, pending withdrawals). */
export async function readState(net, addr) {
  const url = NETS[net].rpc;
  const seal = `gno.land/r/${NS}/coalseal`;
  const vault = `gno.land/r/${NS}/coalvault`;
  const [info, roots, epoch, vj] = await Promise.all([
    abci(url, 'vm/qeval', `${seal}.SealInfo("${addr}")`),
    abci(url, 'vm/qeval', `${seal}.Roots("${addr}")`),
    abci(url, 'vm/qeval', `${seal}.Epoch("${addr}")`),
    abci(url, 'vm/qrender', `${vault}:ai/account/${addr}`).then((t) => JSON.parse(t)).catch(() => null),
  ]);
  const i = evalValues(info), r = evalValues(roots);
  const height = vj?.height ?? Number((await rpc(url, 'status', {})).sync_info.latest_block_height);
  const acc = vj?.account;
  return {
    height,
    bound: (i[0] ?? '') !== '',
    kind: i[0] ?? '',
    bindHeight: Number(i[1] ?? 0),
    finalHeight: Number(i[2] ?? 0),
    final: i[3] === 'true',
    rootSha: r[0] ?? '',
    rootKec: r[1] ?? '',
    epoch: Number(evalValues(epoch)[0] ?? 0),
    vaultSeen: !!acc,
    refused: acc?.refused_requests ?? 0,
    pending: Array.isArray(acc?.pending) ? acc.pending.length : 0,
    balance: acc?.balance ?? 0,
  };
}

const short = (a) => `${a.slice(0, 8)}...${a.slice(-5)}`;
const utc = (ms) => new Date(ms).toISOString().slice(11, 16) + ' UTC';
const KIND = { key: 'a key-only seal (provisional for about a day, replaceable by your seed proof)', xpub: 'a seed-backed seal', ancestor: 'an ancestor seal' };

/**
 * Compare the previous state with the current one. Returns { lines, urgent } where lines are plain-English messages.
 * prev === null is the first run: the current state is reported once, with a warning if it is provisional.
 */
export function diff(prev, cur, addr, net, spb = 5, nowMs = Date.now()) {
  const lines = [];
  let urgent = false;
  const who = short(addr);
  const left = Math.max(0, cur.finalHeight - cur.height);
  const deadline = utc(nowMs + left * spb * 1000);
  const rescue = `${SITE}/app/rescue?address=${addr}`;
  const act = `If it was not you, open ${rescue} before block ${cur.finalHeight} (about ${deadline}).`;
  const provisional = cur.bound && !cur.final;

  if (!prev) {
    if (!cur.bound) lines.push(`${who} is not sealed on ${NETS[net].label} (block ${cur.height}). Watching.`);
    else if (cur.final) lines.push(`${who} has a final seal (${cur.kind}, epoch ${cur.epoch}, sealed at block ${cur.bindHeight}). Watching for changes.`);
    else {
      urgent = true;
      lines.push(`${who} has a provisional seal (${cur.kind}) made at block ${cur.bindHeight}; it becomes final at block ${cur.finalHeight}. ${act}`);
    }
    if (cur.refused) lines.push(`${cur.refused} withdrawal attempt(s) on ${who} were refused by the vault so far.`);
    return { lines, urgent };
  }

  if (!prev.bound && cur.bound) {
    urgent = true;
    lines.push(`Someone sealed ${who} at block ${cur.bindHeight}: ${KIND[cur.kind] || cur.kind}. ${cur.final ? 'It is already final.' : act}`);
  } else if (prev.bound && !cur.bound) {
    lines.push(`The seal on ${who} is gone (the account reads as not sealed now).`);
  } else if (prev.bound && cur.bound) {
    const replaced = prev.rootSha !== cur.rootSha || prev.rootKec !== cur.rootKec || prev.epoch !== cur.epoch || prev.bindHeight !== cur.bindHeight;
    if (replaced) {
      urgent = !cur.final;
      lines.push(`The seal on ${who} was replaced at block ${cur.bindHeight} (epoch ${prev.epoch} -> ${cur.epoch}). ${cur.final ? 'It is final.' : act}`);
    }
    if (prev.kind !== cur.kind) lines.push(`The seal tier on ${who} changed from ${prev.kind} to ${cur.kind}.`);
    if (!prev.final && cur.final) lines.push(`The seal on ${who} is now final. Only a seed proof from the sealed seed can move it from here.`);
  }

  if (cur.refused > prev.refused) {
    urgent = true;
    lines.push(`${cur.refused - prev.refused} new withdrawal attempt(s) on ${who} were refused by the vault (${cur.refused} in total). Someone is trying to take coins with a normal key.`);
  }
  if (cur.pending > prev.pending) lines.push(`${cur.pending - prev.pending} new pending withdrawal(s) on ${who} in the vault. Check them at ${SITE}/app/vault/withdraw`);

  if (provisional && left <= SOON_BLOCKS && !cur.warnedSoon) {
    urgent = true;
    lines.push(`The provisional seal on ${who} becomes final in about ${Math.max(1, Math.round((left * spb) / 60))} minutes (block ${cur.finalHeight}). ${act}`);
    cur.warnedSoon = true;
  }
  return { lines, urgent };
}

async function notify(topic, title, message, urgent) {
  const r = await fetch(`https://ntfy.sh/${topic}`, {
    method: 'POST',
    headers: { Title: title, Priority: urgent ? 'high' : 'default', Tags: urgent ? 'warning' : 'information_source' },
    body: message,
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`ntfy.sh answered HTTP ${r.status}`);
  return r.status;
}

function loadState(file) {
  try { const s = JSON.parse(readFileSync(file, 'utf8')); return s && typeof s === 'object' ? s : null; } catch { return null; }
}

async function main(o) {
  const prev = loadState(o.state);
  const cur = await readState(o.net, o.addr);
  const spb = await secondsPerBlock(NETS[o.net].rpc, cur.height);
  if (prev?.warnedSoon && cur.bound && !cur.final && prev.finalHeight === cur.finalHeight) cur.warnedSoon = true;
  const { lines, urgent } = diff(prev, cur, o.addr, o.net, spb);
  if (lines.length === 0) console.log(`No change for ${short(o.addr)} on ${NETS[o.net].label} (block ${cur.height}${cur.bound ? `, seal ${cur.final ? 'final' : 'provisional'}` : ', not sealed'}).`);
  else for (const l of lines) console.log(l);
  if (o.ntfy && lines.length) {
    const code = await notify(o.ntfy, urgent ? 'Coalmine: check your account now' : 'Coalmine: account update', lines.join('\n'), urgent);
    console.log(`Sent to ntfy.sh/${o.ntfy.slice(0, 4)}... (HTTP ${code}).`);
  }
  writeFileSync(o.state, JSON.stringify(cur, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`coalmine-watch: ${e.message}`); process.exit(2); }
  // A node or network hiccup is not an alert: say so, keep the old state, exit 0 so a scheduled run does not look broken.
  main(o).then(() => process.exit(0), (e) => { console.error(`coalmine-watch: could not check this time (${e.message}). Will try again next run.`); process.exit(0); });
}
