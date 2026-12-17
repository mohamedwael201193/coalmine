#!/usr/bin/env node
// Coalmine verifier. Node 18+, no dependencies, read-only (no keys, no transactions).
//
//   node tools/verify/verify.mjs            mainnet (gnoland-1)
//   node tools/verify/verify.mjs --net onyx Onyx testnet
//
// 1. Source:  every .gno file (not tests) of the nine packages, fetched from the chain
//             with vm/qfile, must equal the file in gno/ byte for byte (CRLF normalised).
// 2. Txs:     every transaction in gno/MAINNET.md exists on mainnet, at the stated
//             height (when the table gives one), and succeeded. Mainnet only.
// 3. State:   the thief's destination holds 0 ugnot; coalvault renders. Mainnet only
//             for the destination check (the address is a mainnet one).
// 4. Meaning: read-only vm/qeval and vm/qrender calls that check what the chain state
//             MEANS (outflow 1 void and unpaid, the four seals, the canary escrow, the
//             key count, the vault backed). Mainnet only (the accounts are mainnet ones).
// Exit code 1 on any FAIL.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const NS = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const THIEF = 'g1exu0fp83jnuaxen8rznry32zqawd8dcxq7j0as';
const NETS = {
  mainnet: { rpc: 'https://rpc.gno.land:443', chain: 'gnoland-1' },
  onyx: { rpc: 'https://rpc.onyx.testnets.gno.land:443', chain: 'onyx' },
};
const PACKAGES = [
  'p/lamport2', 'p/bip32proof', 'p/sealcore', 'p/vaultcore4',
  'r/coalseal', 'r/coalvault', 'r/coaltips', 'r/coalkeys', 'r/coalcanary3',
];

const args = process.argv.slice(2);
const netName = args.includes('--net') ? args[args.indexOf('--net') + 1] : 'mainnet';
const net = NETS[netName];
if (!net) { console.error(`unknown net "${netName}" (use mainnet or onyx)`); process.exit(2); }

const rows = []; // {section, item, status, note}
const add = (section, item, status, note = '') => rows.push({ section, item, status, note });

async function rpcPost(method, params) {
  const res = await fetch(net.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Returns {err, data(Buffer)}.
async function query(path, data) {
  const j = await rpcPost('abci_query', { path, data: Buffer.from(data).toString('base64') });
  const base = j.result.response.ResponseBase;
  if (base.Error) return { err: (base.Log || JSON.stringify(base.Error)).split('\n')[0], data: null };
  return { err: null, data: base.Data ? Buffer.from(base.Data, 'base64') : Buffer.alloc(0) };
}

const norm = (buf) => Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');

// ---------------------------------------------------------------- 1. source
async function checkSource() {
  for (const pkg of PACKAGES) {
    const [kind, name] = pkg.split('/');
    const dir = join(ROOT, 'gno', kind, name);
    const local = readdirSync(dir).filter((f) => f.endsWith('.gno') && !f.endsWith('_test.gno') && !f.endsWith('_filetest.gno'));
    const base = `gno.land/${kind}/${NS}/${name}`;
    let listing;
    try {
      listing = await query('vm/qfile', base);
    } catch (e) { add('source', pkg, 'FAIL', `rpc error: ${e.message}`); continue; }
    if (listing.err) {
      // Not deployed on this chain: say so, do not call it a mismatch.
      add('source', pkg, netName === 'mainnet' ? 'FAIL' : 'SKIP', `not on this chain (${listing.err.slice(0, 60)})`);
      continue;
    }
    const remoteFiles = listing.data.toString('utf8').split('\n').filter(Boolean);
    let ok = 0; const bad = [];
    for (const f of local) {
      if (!remoteFiles.includes(f)) { bad.push(`${f}: missing on chain`); continue; }
      const r = await query('vm/qfile', `${base}/${f}`);
      if (r.err) { bad.push(`${f}: ${r.err.slice(0, 60)}`); continue; }
      const a = norm(r.data), b = norm(readFileSync(join(dir, f)));
      if (a.equals(b)) ok++; else bad.push(`${f}: differs (chain ${a.length} bytes, repo ${b.length} bytes)`);
    }
    add('source', pkg, bad.length ? 'FAIL' : 'PASS', bad.length ? bad.join('; ') : `${ok} file(s) identical`);
  }
}

// ---------------------------------------------------------------- 2. transactions
function parseTable() {
  const md = readFileSync(join(ROOT, 'gno', 'MAINNET.md'), 'utf8').split('\n');
  const out = [];
  for (const line of md) {
    if (!line.startsWith('|')) continue;
    const hm = line.match(/`([A-Za-z0-9+/]{43}=)`/);
    if (!hm) continue;
    const cells = line.split('|').map((c) => c.trim());
    const block = /^\d+$/.test(cells[1]) ? Number(cells[1]) : null;
    const what = cells.length > 4 ? cells.slice(2, -2).join(' | ') : cells[1];
    out.push({ block, hash: hm[1], what: what.replace(/\*\*|\[|\]\([^)]*\)/g, '').slice(0, 60) });
  }
  return out;
}

// Name the realm call inside the amino-encoded tx. Package submissions print nothing.
const KNOWN_FUNCS = /SealWithKey|SealWithXpub|Commit|Escalate|Rotate|Deposit|Request|Settle|Spend|Register|Authorize/;
function decodeFunc(txB64) {
  try {
    const s = Buffer.from(txB64, 'base64').toString('latin1');
    const m = s.match(/gno\.land\/r\/g1[a-z0-9]+\/(coal[a-z0-9]+)/);
    if (!m) return '';
    const f = s.slice(m.index + m[0].length).match(KNOWN_FUNCS);
    return f ? `${m[1]}.${f[0]}` : '';
  } catch { return ''; }
}

async function checkTxs() {
  const txs = parseTable();
  if (!txs.length) { add('tx', 'gno/MAINNET.md', 'FAIL', 'no transactions found in table'); return; }
  const seen = new Set();
  for (const t of txs) {
    if (seen.has(t.hash)) continue; seen.add(t.hash);
    const hex = '0x' + Buffer.from(t.hash, 'base64').toString('hex');
    const label = `${t.block ?? 'pkg'} ${t.hash.slice(0, 10)}…`;
    try {
      const res = await fetch(`${net.rpc}/tx?hash=${hex}`);
      const j = await res.json();
      if (j.error || !j.result) { add('tx', label, 'FAIL', `not found: ${(j.error && (j.error.data || j.error.message)) || res.status}`); continue; }
      const r = j.result;
      const err = r.tx_result?.ResponseBase?.Error ?? r.tx_result?.Error ?? null;
      const height = Number(r.height);
      const notes = [`height ${height}`];
      let st = 'PASS';
      if (err) { st = 'FAIL'; notes.push('tx failed on chain'); }
      if (t.block !== null && t.block !== height) { st = 'FAIL'; notes.push(`table says ${t.block}`); }
      const fn = t.block !== null ? decodeFunc(r.tx) : "";
      if (fn) notes.push(fn);
      add('tx', label, st, notes.join(', '));
    } catch (e) { add('tx', label, 'FAIL', `rpc error: ${e.message}`); }
  }
}

// ---------------------------------------------------------------- 3. state
async function checkState() {
  if (netName === 'mainnet') {
    try {
      const a = await query(`auth/accounts/${THIEF}`, '');
      const b = await query(`bank/balances/${THIEF}`, '');
      const accEmpty = !a.err && a.data.toString() === 'null';
      const bal = b.data ? b.data.toString().replace(/"/g, '') : '';
      if (a.err || b.err) add('state', 'thief destination balance', 'FAIL', (a.err || b.err).slice(0, 80));
      else if (bal === '' && accEmpty) add('state', 'thief destination balance', 'PASS', `${THIEF.slice(0, 10)}…: no account, 0 ugnot`);
      else if (bal === '') add('state', 'thief destination balance', 'PASS', `${THIEF.slice(0, 10)}…: 0 ugnot`);
      else add('state', 'thief destination balance', 'FAIL', `holds ${bal}`);
    } catch (e) { add('state', 'thief destination balance', 'FAIL', e.message); }
  } else {
    add('state', 'thief destination balance', 'SKIP', 'mainnet address');
  }
  try {
    const r = await query('vm/qrender', `gno.land/r/${NS}/coalvault:`);
    if (r.err) add('state', 'coalvault Render', 'FAIL', r.err.slice(0, 80));
    else {
      const text = r.data.toString('utf8').split('\n').filter((l) => l.trim());
      add('state', 'coalvault Render', text.length ? 'PASS' : 'FAIL', text.length ? `${text.length} non-empty lines` : 'empty');
      renderHead = text.slice(0, 6);
    }
  } catch (e) { add('state', 'coalvault Render', 'FAIL', e.message); }
}
let renderHead = [];

// ---------------------------------------------------------------- 4. meaning
const REALM = (n) => `gno.land/r/${NS}/${n}`;
const ACCOUNTS = {
  1: { addr: 'g1xme3scj3q5kgwj7f2tz7lkkpec4j7r300g637h', kind: 'key' },
  2: { addr: 'g10slpt6ytpsmcauvyvcp8hg8krce89uqenj94wr', kind: 'xpub' },
  3: { addr: 'g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf', kind: 'xpub' },
  4: { addr: 'g1r6snqj7aallq0wgsx8z0ez89j7etc0798905ma', kind: 'ancestor' },
};
// vm/qeval prints one "(value type)" per return value, e.g. ("xpub" string) or (true bool).
function evalVals(buf) {
  const out = [];
  for (const m of buf.toString('utf8').matchAll(/^\((.*) (string|bool|int64|int|uint64|address)\)$/gm)) {
    const [, v, t] = m;
    out.push(t === 'string' ? v.replace(/^"|"$/g, '') : t === 'bool' ? v === 'true' : t === 'address' ? v : Number(v));
  }
  return out;
}
async function ev(realm, expr) {
  const r = await query('vm/qeval', `${REALM(realm)}.${expr}`);
  if (r.err) throw new Error(r.err.slice(0, 80));
  const v = evalVals(r.data);
  if (!v.length) throw new Error(`cannot parse: ${r.data.toString('utf8').slice(0, 60)}`);
  return v;
}
const gnot = (u) => `${u / 1e6} GNOT`;
async function meaning(item, fn) {
  try { const [ok, note] = await fn(); add('meaning', item, ok === 'pending' ? 'WAIT' : ok ? 'PASS' : 'FAIL', note); }
  catch (e) { add('meaning', item, 'FAIL', `rpc error: ${e.message}`); }
}

async function checkMeaning() {
  if (netName !== 'mainnet') { add('meaning', 'state meaning checks', 'SKIP', 'mainnet accounts; use --net mainnet'); return; }
  const stat = await (await fetch(`${net.rpc}/status`)).json();
  const now = Number(stat.result.sync_info.latest_block_height);
  let ai = null;
  try { ai = JSON.parse((await query('vm/qrender', `${REALM('coalvault')}:ai`)).data.toString('utf8')); } catch { /* each check reports it */ }
  const needAi = () => { if (!ai) throw new Error('coalvault :ai render unavailable'); return ai; };

  await meaning('coalvault outflow 1 is void', async () => {
    const r = await query('vm/qrender', `${REALM('coalvault')}:outflow/1`);
    if (r.err) throw new Error(r.err);
    const t = r.data.toString('utf8');
    const status = (t.match(/\| Status \| (\w+) \|/) || [])[1];
    const reason = (t.match(/\| Reason \| (.*?) \|/) || [])[1];
    return [status === 'void', `status ${status}, reason "${reason}"`];
  });
  await meaning('coalvault outflow 1 paid 0', async () => {
    const a = needAi();
    const o = a.recent_outflows.find((x) => x.id === 1);
    if (!o) throw new Error('outflow 1 not in the recent list');
    const settled = a.recent_outflows.filter((x) => x.status === 'settled').reduce((s, x) => s + x.amount, 0);
    const covered = a.totals.outflows === a.recent_outflows.length; // the list holds every outflow
    return [o.status === 'void' && covered && a.totals.paid_out === settled,
      `outflow 1 asked ${gnot(o.amount)}, status ${o.status}; vault paid out ${a.totals.paid_out} ugnot in total = the ${settled} ugnot of the settled outflows, so 0 for outflow 1`];
  });
  const seal = {};
  for (const [n, a] of Object.entries(ACCOUNTS)) {
    await meaning(`account ${n} ${a.addr.slice(0, 10)}… has a ${a.kind} seal`, async () => {
      const [kind, bindH, finalH, final] = await ev('coalseal', `SealInfo("${a.addr}")`);
      const epoch = (await ev('coalseal', `Epoch("${a.addr}")`))[0];
      seal[n] = { kind, bindH, finalH, final, epoch };
      return [kind === a.kind, `kind ${kind}, bound at ${bindH}, final from ${finalH}, final ${final}, epoch ${epoch}`];
    });
  }
  await meaning('account 3 is at epoch 1 (rotated at block 2333330)', async () => {
    const ep = (await ev('coalseal', `Epoch("${ACCOUNTS[3].addr}")`))[0];
    return [ep === 1, `epoch ${ep}`];
  });
  await meaning('account 1 key seal is final', async () => {
    const [kind, , finalH, final] = await ev('coalseal', `SealInfo("${ACCOUNTS[1].addr}")`);
    // A seal becomes final K blocks after it was bound. Before that block it is a valid seal but not final yet:
    // reported as WAIT (not a failure) with the blocks left; it turns PASS by itself, and FAILs if the chain
    // is past the final block while the realm still says not final.
    if (kind !== 'key') return [false, `kind ${kind}`];
    if (final === true) return [true, `kind key, final (final from block ${finalH}, chain at ${now})`];
    if (now < finalH) return ['pending', `kind key, NOT final yet: final from block ${finalH}, chain at ${now}, ${finalH - now} blocks left`];
    return [false, `chain at ${now} is past block ${finalH} but the realm says final=false`];
  });
  await meaning('coalcanary3 escrow >= 10 GNOT', async () => {
    const e = (await ev('coalcanary3', 'Escrow()'))[0];
    return [e >= 10_000_000, `escrow ${gnot(e)}`];
  });
  await meaning('coalcanary3 Demonstrated() is false', async () => {
    const d = (await ev('coalcanary3', 'Demonstrated()'))[0];
    return [d === false, `Demonstrated ${d}`];
  });
  await meaning('coalkeys KeyCount(account 3) == 64', async () => {
    const k = (await ev('coalkeys', `KeyCount("${ACCOUNTS[3].addr}")`))[0];
    return [k === 64, `KeyCount ${k}`];
  });
  await meaning('coalvault fully backed (bank >= owed)', async () => {
    const t = needAi().totals;
    return [t.backed === true && t.bank_ugnot >= t.liabilities,
      `bank ${gnot(t.bank_ugnot)} >= owed ${gnot(t.liabilities)} (free ${gnot(t.balances)} + pending ${gnot(t.pending)}), backed ${t.backed}`];
  });
}

// ---------------------------------------------------------------- run
let height = '?';
try {
  const st = await (await fetch(`${net.rpc}/status`)).json();
  height = st.result.sync_info.latest_block_height;
  console.log(`Coalmine verifier: ${netName} (${st.result.node_info.network}), ${net.rpc}, latest block ${height}`);
} catch (e) { console.log(`Coalmine verifier: ${netName}, ${net.rpc} (status unavailable: ${e.message})`); }

await checkSource();
if (netName === 'mainnet') await checkTxs();
else add('tx', 'gno/MAINNET.md', 'SKIP', 'mainnet transactions; use --net mainnet');
await checkState();
await checkMeaning();

const w = Math.max(...rows.map((r) => r.item.length));
console.log('');
let section = '';
for (const r of rows) {
  if (r.section !== section) { section = r.section; console.log(`\n[${section}]`); }
  console.log(`  ${r.status.padEnd(4)}  ${r.item.padEnd(w)}  ${r.note}`);
}
if (renderHead.length) {
  console.log('\ncoalvault Render, first lines:');
  for (const l of renderHead) console.log('  | ' + l.slice(0, 110));
}
const count = (s) => rows.filter((r) => r.status === s).length;
const fails = count('FAIL');
console.log(`\nSUMMARY ${netName}: ${count('PASS')} PASS, ${fails} FAIL, ${count('SKIP')} SKIP` + (count('WAIT') ? `, ${count('WAIT')} WAIT (not final yet, not a failure)` : ''));
process.exit(fails ? 1 : 0);
