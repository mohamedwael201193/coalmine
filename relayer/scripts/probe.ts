// Manual check against a live chain. usage: set -a; . ../.env; set +a; npx tsx scripts/probe.ts [--send]
import { GnoChain } from '../src/chain.js';
import { loadConfig } from '../src/config.js';
import { GnoWallet, GnoJSONRPCProvider } from '@gnolang/gno-js-client';
import { TransactionEndpoint } from '@gnolang/tm2-js-client';

const cfg = loadConfig();
const chain = await GnoChain.connect(cfg);
console.log('relayer', chain.address(), 'balance', await chain.balance(), 'height', await chain.height());
const addr = process.env.PROBE_ADDR ?? 'g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773';
try {
  console.log('published?', await chain.published(addr));
} catch (e) {
  console.log('published() ->', (e as Error).message.slice(0, 160));
}
if (process.argv.includes('--attempt')) {
  // needs a live drillvault and a real published key + signature in PROBE_* env
  const r = await chain.attempt(
    { addr, to: process.env.PROBE_TO!, amount: process.env.PROBE_AMOUNT!, nonce: process.env.PROBE_NONCE!, sig64: process.env.PROBE_SIG!, thief: undefined },
    'coalmine probe',
  );
  console.log(r);
}
if (process.argv.includes('--send')) {
  const p = await GnoJSONRPCProvider.create(cfg.rpc);
  const w = await GnoWallet.fromMnemonic(cfg.mnemonic);
  w.connect(p);
  const r = await w.transferFunds(chain.address(), new Map([['ugnot', 1]]), TransactionEndpoint.BROADCAST_TX_COMMIT, { gas_wanted: 2_000_000n, gas_fee: '100000ugnot' });
  console.log('self-send ok, hash', r.hash, 'height', r.height, 'gas used', r.deliver_tx.GasUsed);
}
