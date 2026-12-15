import { useQuery } from '@tanstack/react-query';
import { chainStatus, qrender, RealmNotDeployedError } from './rpc';
import { NETWORKS, NAMESPACE, REALM_KEYS, REALM_NAME, DRILL_NET, realmNet, realmPath, type NetId } from './networks';
import { parseQrcOverview, parseThieves } from './parse';
import { commitHash } from '../lib/commit';
import { readDrillKey } from './queries';
import { addressFromPub, pubFromPriv, signWithdraw, verifyWithdraw } from '../lib/signing';
import { TV1 } from '../lib/artefact';
import { utf8ToB64 } from '../lib/hex';

export type CheckStatus = 'pass' | 'fail' | 'pending';
export interface Check { id: string; label: string; status: CheckStatus; detail: string }

/** BIP-32 test vector 1, master public key (public spec constant; also asserted in the unit tests). */
export const TV1_MASTER_PUB = '0339a36013301597daef41fbe593a02cc513d0b55527ec2df1050e2e8ff49c85c2';

export function selfTest(): Check {
  try {
    const pub = pubFromPriv(TV1.masterPrivHex);
    return pub === TV1_MASTER_PUB
      ? { id: 'curve', label: 'Browser secp256k1 matches BIP-32 test vector 1', status: 'pass', detail: `pub ${pub.slice(0, 12)}\u2026 reproduced from the public test-vector key` }
      : { id: 'curve', label: 'Browser secp256k1 matches BIP-32 test vector 1', status: 'fail', detail: 'derived public key differs from the vector' };
  } catch (e) {
    return { id: 'curve', label: 'Browser secp256k1 matches BIP-32 test vector 1', status: 'fail', detail: String(e) };
  }
}

/** The cross-language commit vector shared by gno/p/qrc tests and tools/rescue. */
export function commitVectorTest(): Check {
  const label = 'Browser commit hash equals the Gno and Go vector';
  try {
    const h = commitHash('g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773', 'aa'.repeat(32), 'bb'.repeat(32), 'cc'.repeat(32),
      '03e2e96c56f8029cb363056ed543a801f75cfb4526667d4c4c5374a20257a771af', '53b903923092b16614d9fc4ad3aedf4df81a8b7e7eebecd3a89a4ebbbae29a16');
    const want = 'ed5d1f67cbe24573d653d2c7368f49ef1d224164b87b15e81a960dcac60eb26e';
    return { id: 'commit', label, status: h === want ? 'pass' : 'fail', detail: `h = ${h.slice(0, 16)}\u2026 (p/qrc and tools/rescue assert the same value)` };
  } catch (e) {
    return { id: 'commit', label, status: 'fail', detail: String(e) };
  }
}

export async function runChecks(net: NetId, signal?: AbortSignal): Promise<Check[]> {
  const out: Check[] = [selfTest(), commitVectorTest()];
  try {
    const st = await chainStatus(net, signal);
    out.push({ id: 'rpc', label: `${NETWORKS[net].label} RPC answers`, status: st.chainId === NETWORKS[net].chainId ? 'pass' : 'fail', detail: `chain ${st.chainId}, block ${st.height.toLocaleString('en-US')}` });
  } catch (e) {
    out.push({ id: 'rpc', label: `${NETWORKS[net].label} RPC answers`, status: 'fail', detail: String((e as Error).message) });
    return out;
  }
  // The drill is checked on Onyx testnet below, so it is not one of the realms this network deploys.
  const keys = REALM_KEYS.filter((k) => realmNet(k, net) === net);
  const deployed: string[] = [];
  const missing: string[] = [];
  for (const k of keys) {
    try { await qrender(net, realmPath(k), '', signal); deployed.push(k); }
    catch (e) { if (e instanceof RealmNotDeployedError) missing.push(k); else throw e; }
  }
  out.push({
    id: 'realms', label: 'Realms deployed',
    status: missing.length === 0 ? 'pass' : 'pending',
    detail: missing.length === 0 ? `${keys.map((k) => REALM_NAME[k]).join(', ')} at ${NAMESPACE.slice(0, 10)}\u2026` : `not deployed yet: ${missing.map((k) => REALM_NAME[k as keyof typeof REALM_NAME]).join(', ')}`,
  });
  // the headline: a Request from a sealed account was refused and logged, and coalqrc holds the seal
  if (!missing.includes('vault') && !missing.includes('qrc')) {
    try {
      const [ai, qmd, qai] = await Promise.all([
        qrender(net, realmPath('vault'), 'ai', signal), qrender(net, realmPath('qrc'), '', signal), qrender(net, realmPath('qrc'), 'ai', signal),
      ]);
      const refused = parseThieves('', ai).filter((t) => t.source === 'request' && /sealed/.test(t.reason));
      const q = parseQrcOverview(qmd, qai);
      out.push({
        id: 'sealed-refused', label: 'A Request from a sealed account was refused and logged',
        status: refused.length > 0 && (q.sealed ?? 0) > 0 ? 'pass' : 'pending',
        detail: refused.length > 0 ? `${REALM_NAME.vault} Hall of Thieves: ${refused.length} refused Request${refused.length === 1 ? '' : 's'} ("${refused[refused.length - 1].reason}"); coalqrc: ${q.sealed ?? '?'} sealed` : 'no refused Request in the recent Hall of Thieves yet',
      });
    } catch (e) {
      out.push({ id: 'sealed-refused', label: 'A Request from a sealed account was refused and logged', status: 'fail', detail: String((e as Error).message) });
    }
  }
  // published drill key -> derived address, and a sign/verify round trip. The drill is Onyx testnet only, whatever net is shown.
  const drillChain = NETWORKS[DRILL_NET].chainId;
  const drillLabel = 'Published drill key (Onyx testnet) derives the published address';
  const sigLabel = 'Published drill key (Onyx testnet) signs; signature verifies';
  try {
    const dk = await readDrillKey(signal);
    const k = dk?.published;
    if (!k?.privHex) {
      out.push({ id: 'drillkey', label: drillLabel, status: 'pending', detail: `${REALM_NAME.drillvault} renders no private key yet` });
      out.push({ id: 'sig', label: sigLabel, status: 'pending', detail: 'waiting for the published key' });
    } else {
      const pub = pubFromPriv(k.privHex);
      const addr = addressFromPub(pub);
      const ok = (!k.pubHex || k.pubHex === pub) && (!k.address || k.address === addr);
      out.push({ id: 'drillkey', label: drillLabel, status: ok ? 'pass' : 'fail', detail: `${addr}` });
      const s = signWithdraw(k.privHex, { chainId: drillChain, addr, to: addr, amount: '1', nonce: '1' });
      out.push({ id: 'sig', label: sigLabel, status: verifyWithdraw(pub, s.hashHex, s.sigHex) ? 'pass' : 'fail', detail: `sig ${s.sigHex.slice(0, 16)}\u2026 verified against ${pub.slice(0, 12)}\u2026` });
    }
  } catch (e) {
    if (e instanceof RealmNotDeployedError) {
      out.push({ id: 'drillkey', label: drillLabel, status: 'pending', detail: `${REALM_NAME.drillvault} not deployed on Onyx testnet yet` });
      out.push({ id: 'sig', label: sigLabel, status: 'pending', detail: `${REALM_NAME.drillvault} not deployed on Onyx testnet yet` });
    } else {
      out.push({ id: 'drillkey', label: drillLabel, status: 'fail', detail: String((e as Error).message) });
    }
  }
  return out;
}

export function useChecks(net: NetId) {
  return useQuery({ queryKey: ['checks', net], queryFn: ({ signal }) => runChecks(net, signal), refetchInterval: 60_000, retry: 0 });
}

/** The exact read commands a judge can paste, generated from the same paths the app queries. */
export function readCommands(net: NetId) {
  const rpc = NETWORKS[net].rpc;
  const thieves = `${realmPath('vault')}:thieves`;
  return {
    gnokey: `gnokey query vm/qrender -data "${thieves}" -remote ${rpc}`,
    curl: `curl -s -X POST ${rpc} -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qrender","data":"${utf8ToB64(thieves)}"}}'`,
    qrc: `gnokey query vm/qrender -data "${realmPath('qrc')}:rescues" -remote ${rpc}`,
    test: 'for d in gno/p/lamport gno/p/bip32proof gno/p/qrc gno/p/coalcore3 gno/r/coalqrc gno/r/coalmine3 gno/r/coaldrill3 gno/r/coaltipjar; do (cd $d && gno test -v .); done',
  };
}
