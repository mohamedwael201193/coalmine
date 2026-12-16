import { useQuery } from '@tanstack/react-query';
import { chainStatus, qrender, RealmNotDeployedError } from './rpc';
import { NETWORKS, NAMESPACE, REALM_KEYS, REALM_NAME, realmPath, type NetId } from './networks';
import { parseSealAi, parseVaultAi } from './parse';
import { Lamport } from '../engine/lamport';
import { recoverySeed } from '../engine/recovery';
import { pubFromPriv } from '../lib/signing';
import { TV1 } from '../lib/artefact';
import { utf8ToB64 } from '../lib/hex';

export type CheckStatus = 'pass' | 'fail' | 'pending';
export interface Check { id: string; label: string; status: CheckStatus; detail: string }

/** BIP-32 test vector 1, master public key (public spec constant). */
export const TV1_MASTER_PUB = '0339a36013301597daef41fbe593a02cc513d0b55527ec2df1050e2e8ff49c85c2';

/** The public test recovery words (abandon x23 art), the account they are checked for (epoch 0) and the roots the Go tool records for them. */
export const TEST_ADDRESS = 'g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773';
export const TEST_WORDS = `${'abandon '.repeat(23)}art`;
export const TEST_ROOTS = {
  sha: '0c6547730c2aacfd25afd91ae27b058dd5d3cb2c4dfc3ea9692bb6c0363d25b0',
  kec: '98ac95a359741787836add1843047581b20ad4154b1185f4209ccd51c0c47fe7',
};

export function selfTest(): Check {
  const label = 'Browser secp256k1 matches BIP-32 test vector 1';
  try {
    const pub = pubFromPriv(TV1.masterPrivHex);
    return pub === TV1_MASTER_PUB
      ? { id: 'curve', label, status: 'pass', detail: `pub ${pub.slice(0, 12)}… reproduced from the public test-vector key` }
      : { id: 'curve', label, status: 'fail', detail: 'derived public key differs from the vector' };
  } catch (e) {
    return { id: 'curve', label, status: 'fail', detail: String(e) };
  }
}

/** Builds both one-time key trees in this browser and compares the two roots with the ones the Go tool and BUILD_V4.md record. */
export function lamportVectorTest(): Check {
  const label = 'Browser one-time keys give the roots the Go tool records';
  try {
    const l = Lamport.createSync(recoverySeed(TEST_WORDS), TEST_ADDRESS, 0);
    const ok = l.rootShaHex === TEST_ROOTS.sha && l.rootKecHex === TEST_ROOTS.kec;
    return { id: 'lamport', label, status: ok ? 'pass' : 'fail', detail: ok ? `SHA-256 root ${l.rootShaHex.slice(0, 12)}… and Keccak-256 root ${l.rootKecHex.slice(0, 12)}… from the public test words` : 'the roots differ from the recorded vector' };
  } catch (e) {
    return { id: 'lamport', label, status: 'fail', detail: String(e) };
  }
}

export async function runChecks(net: NetId, signal?: AbortSignal): Promise<Check[]> {
  const out: Check[] = [selfTest(), lamportVectorTest()];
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
    detail: missing.length === 0 ? `${REALM_KEYS.map((k) => REALM_NAME[k]).join(', ')} at ${NAMESPACE.slice(0, 10)}…` : `not deployed yet: ${missing.map((k) => REALM_NAME[k as keyof typeof REALM_NAME]).join(', ')}`,
  });
  if (!missing.includes('vault') && !missing.includes('seal')) {
    try {
      const [v, s] = await Promise.all([qrender(net, realmPath('vault'), 'ai', signal), qrender(net, realmPath('seal'), 'ai', signal)]);
      const vo = parseVaultAi(v), so = parseSealAi(s);
      const n = vo.thieves ?? 0;
      out.push({
        id: 'refused', label: 'A withdrawal from a sealed account was refused and logged',
        status: n > 0 && (so.sealed ?? 0) > 0 ? 'pass' : 'pending',
        detail: n > 0 ? `coalvault Hall of Thieves: ${n} refused ("${vo.recentThieves[0]?.verdict ?? ''}"); coalseal: ${so.sealed ?? '?'} sealed` : 'no refused withdrawal in the Hall of Thieves yet',
      });
    } catch (e) {
      out.push({ id: 'refused', label: 'A withdrawal from a sealed account was refused and logged', status: 'fail', detail: String((e as Error).message) });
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
    seal: `gnokey query vm/qrender -data "${realmPath('seal')}:events" -remote ${rpc}`,
    test: 'for d in gno/p/lamport2 gno/p/bip32proof gno/p/sealcore gno/p/vaultcore4 gno/r/coalseal gno/r/coalvault gno/r/coaltips gno/r/coalkeys gno/r/coalcanary3; do (cd $d && gno test -v .); done; (cd tools/rescue && go test ./...)',
  };
}
