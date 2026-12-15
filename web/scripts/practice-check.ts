// Runs the whole practice flow against Onyx with the same runner the /practice page uses.
// usage: tsx scripts/practice-check.ts <relayerUrl>   (testnet only; the runner refuses gnoland-1)
import fs from 'node:fs';
import { PracticeRunner, STORE_KEY, loadPractice, newPractice, STEPS, type Store } from '../src/practice/run';

// State file (throwaway testnet keys only) so a failed run resumes instead of spending a new grant.
const file = process.env.PRACTICE_STATE ?? '';
const store: Store = { getItem: () => (file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null), setItem: (_k, v) => { if (file) fs.writeFileSync(file, v); }, removeItem: () => { if (file) fs.rmSync(file, { force: true }); } };
void STORE_KEY;

const relayerUrl = process.argv[2];
const cfg = { rpc: 'https://rpc.onyx.testnets.gno.land:443', namespace: 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26', relayerUrl };
const r = new PracticeRunner(cfg, store, loadPractice(store) ?? newPractice('onyx-1'));
console.log('address', r.state.address, 'payout', r.state.payoutAddress);
let last = '';
r.subscribe(() => {
  const p = r.phase;
  const line = p.kind === 'waiting' ? `wait ${p.step} ${p.now}/${p.target}` : 'text' in p ? `${p.kind} ${p.step}: ${p.text}` : p.kind === 'error' ? `ERROR ${p.step}: ${p.message}` : p.kind;
  if (line !== last && !(p.kind === 'waiting' && (p.now % 5))) { console.log(new Date().toISOString().slice(11, 19), line); last = line; }
});
await r.run();
if (r.phase.kind === 'user') { console.log('--- clicking thief'); await r.clickThief(); }
console.log(JSON.stringify({ done: r.state.done, tx: r.state.tx, read: r.state.read, hall: r.state.hall, leaf: r.state.leaf, STEPS }, null, 1));
