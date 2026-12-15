// Captures a real read of both networks into src/data/snapshot.json (tagged RECORDED in the UI).
// Usage: npm run snapshot
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NS = process.env.VITE_NAMESPACE || 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const NETS = {
  testnet: process.env.VITE_RPC_TESTNET || 'https://rpc.onyx.testnets.gno.land:443',
  mainnet: process.env.VITE_RPC_MAINNET || 'https://rpc.gno.land:443',
};
const REALMS = ['qrc', 'vault', 'drillvault', 'canary', 'tipjar'];
const REALM_NAME = { qrc: 'coalqrc', vault: 'coalmine3', drillvault: 'coaldrill3', canary: 'coalcanary3', tipjar: 'coaltipjar' }; // v3 on-chain names (gno/BUILD_V3.md)

async function rpc(url, method, params) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(20000),
  });
  return r.json();
}

async function probe(url, pkg) {
  const data = Buffer.from(`${pkg}:`).toString('base64');
  const j = await rpc(url, 'abci_query', { path: 'vm/qrender', data });
  const base = j?.result?.response?.ResponseBase;
  if (base?.Error) return { deployed: false, note: 'package not found' };
  const text = Buffer.from(base?.Data ?? '', 'base64').toString('utf8');
  return { deployed: true, renderBytes: text.length };
}

const out = { capturedAt: new Date().toISOString(), namespace: NS, networks: {} };
for (const [name, url] of Object.entries(NETS)) {
  const entry = { rpc: url, reachable: false, realms: {} };
  try {
    const st = await rpc(url, 'status', {});
    entry.chainId = st.result.node_info.network;
    entry.height = Number(st.result.sync_info.latest_block_height);
    entry.blockTime = st.result.sync_info.latest_block_time;
    entry.reachable = true;
    for (const r of REALMS) entry.realms[r] = await probe(url, `gno.land/r/${NS}/${REALM_NAME[r]}`);
  } catch (e) {
    entry.error = String(e?.message ?? e);
  }
  out.networks[name] = entry;
}
const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'src', 'data', 'snapshot.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
