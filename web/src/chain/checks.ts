import { useQuery } from '@tanstack/react-query';
import { chainStatus, qrender, RealmNotDeployedError } from './rpc';
import { NETWORKS, NAMESPACE, REALM_KEYS, realmPath, type NetId } from './networks';
import { parsePublished } from './parse';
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

export async function runChecks(net: NetId, signal?: AbortSignal): Promise<Check[]> {
  const out: Check[] = [selfTest()];
  try {
    const st = await chainStatus(net, signal);
    out.push({ id: 'rpc', label: `${NETWORKS[net].label} RPC answers`, status: st.chainId === NETWORKS[net].chainId ? 'pass' : 'fail', detail: `chain ${st.chainId}, block ${st.height.toLocaleString('en-US')}` });
  } catch (e) {
    out.push({ id: 'rpc', label: `${NETWORKS[net].label} RPC answers`, status: 'fail', detail: String((e as Error).message) });
    return out;
  }
  const deployed: string[] = [];
  const missing: string[] = [];
  for (const k of REALM_KEYS) {
    try { await qrender(net, realmPath(k), '', signal); deployed.push(k); }
    catch (e) { if (e instanceof RealmNotDeployedError) missing.push(k); else throw e; }
  }
  out.push({
    id: 'realms', label: 'Realms deployed',
    status: missing.length === 0 ? 'pass' : 'pending',
    detail: missing.length === 0 ? `vault, drillvault, canary at ${NAMESPACE.slice(0, 10)}\u2026` : `not deployed yet: ${missing.join(', ')}`,
  });
  // published drill key -> derived address, and a sign/verify round trip
  try {
    const text = await qrender(net, realmPath('drillvault'), '', signal);
    let ai: string | undefined;
    try { ai = await qrender(net, realmPath('drillvault'), 'ai', signal); } catch { /* optional */ }
    const k = parsePublished(text, ai);
    if (!k?.privHex) {
      out.push({ id: 'drillkey', label: 'Published drill key derives the published address', status: 'pending', detail: 'drillvault renders no private key yet' });
      out.push({ id: 'sig', label: 'Published key signs; signature verifies', status: 'pending', detail: 'waiting for the published key' });
    } else {
      const pub = pubFromPriv(k.privHex);
      const addr = addressFromPub(pub);
      const ok = (!k.pubHex || k.pubHex === pub) && (!k.address || k.address === addr);
      out.push({ id: 'drillkey', label: 'Published drill key derives the published address', status: ok ? 'pass' : 'fail', detail: `${addr}` });
      const s = signWithdraw(k.privHex, { chainId: NETWORKS[net].chainId, addr, to: addr, amount: '1', nonce: 'judge' });
      out.push({ id: 'sig', label: 'Published key signs; signature verifies', status: verifyWithdraw(pub, s.hashHex, s.sigHex) ? 'pass' : 'fail', detail: `sig ${s.sigHex.slice(0, 16)}\u2026 verified against ${pub.slice(0, 12)}\u2026` });
    }
  } catch (e) {
    if (e instanceof RealmNotDeployedError) {
      out.push({ id: 'drillkey', label: 'Published drill key derives the published address', status: 'pending', detail: 'drillvault not deployed yet' });
      out.push({ id: 'sig', label: 'Published key signs; signature verifies', status: 'pending', detail: 'drillvault not deployed yet' });
    } else {
      out.push({ id: 'drillkey', label: 'Published drill key derives the published address', status: 'fail', detail: String((e as Error).message) });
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
  const pkg = realmPath('drillvault');
  return {
    gnokey: `gnokey query vm/qrender -data "${pkg}:" -remote ${rpc}`,
    curl: `curl -s -X POST ${rpc} -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qrender","data":"${utf8ToB64(pkg + ':')}"}}'`,
    test: 'gno test -v ./gno/p/keyproof/... ./gno/p/lamport/... ./gno/r/...',
  };
}
