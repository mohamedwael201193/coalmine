// Check script: takes the text produced by the OFFLINE PAGE (seal) and sends Deposit, Commit and Seal on Onyx with it.
// The seed file only supplies the account key that Adena would otherwise sign with. usage: tsx seal-from-text.ts <sealTextFile> <seedFile>
import fs from 'node:fs';
import { decodeSeal, commitArgs, sealArgs, derive, signTx, txHash, feeUgnot, realmPath, rpc } from '../src/engine';
const RPC = 'https://rpc.onyx.testnets.gno.land:443', NS = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const b = decodeSeal(fs.readFileSync(process.argv[2], 'utf8'));
const k = derive(fs.readFileSync(process.argv[3], 'utf8').trim(), 0, b.index);
if (k.address !== b.address) throw new Error('seed does not match the text');
async function send(pkg: string, func: string, args: string[], cap: number, sendUgnot = 0n) {
  const a = await rpc.account(RPC, k.address);
  const msgs = [{ kind: 'call' as const, caller: k.address, pkgPath: pkg, func, args, sendUgnot }];
  const d = (gas: number) => ({ chainId: 'onyx-1', accountNumber: a.accountNumber, sequence: a.sequence, gasWanted: gas, msgs });
  const sim = await rpc.simulate(RPC, signTx(d(cap), k.priv));
  if (sim.failed) throw new Error(func + ' simulation failed: ' + sim.log.slice(0, 300));
  const gas = Math.ceil(sim.gasUsed * 1.1) + 2_000_000;
  const r = await rpc.broadcast(RPC, signTx(d(gas), k.priv));
  console.log(func, 'block', r.height, 'gas', r.gasUsed, 'fee', feeUgnot(gas), r.hash);
  return r;
}
const qrc = realmPath('coalqrc', NS), vault = realmPath('coalmine3', NS);
await send(vault, 'Deposit', [], 100_000_000, 100_000n);
const c = await send(qrc, 'Commit', commitArgs(b), 100_000_000);
await rpc.waitForHeight(RPC, c.height + 5);
const s = await send(qrc, 'Seal', sealArgs(b), 650_000_000);
await rpc.waitForHeight(RPC, s.height + 20);
console.log('bound', await rpc.qeval(RPC, qrc, `IsBound("${k.address}")`), 'sealed(final)', await rpc.qeval(RPC, qrc, `IsSealed("${k.address}")`));
void txHash;
