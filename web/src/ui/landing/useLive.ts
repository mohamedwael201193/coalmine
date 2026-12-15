import { useCanary, useChainStatus, useOverview, useThieves, snapshot } from '../../chain/queries';
import type { NetId } from '../../chain/networks';

/** Settle delay per network from SPEC.md (vault constants). Shown as Recorded until a realm answers. */
export const SPEC_SETTLE: Record<NetId, number> = { testnet: 30, mainnet: 1200 };

/** Everything the landing needs, each figure with its honest source. */
export function useLive(net: NetId) {
  const st = useChainStatus(net);
  const drill = useOverview(net, 'drillvault');
  const prod = useOverview(net, 'vault');
  const canary = useCanary(net);
  const thieves = useThieves(net, 'drillvault');
  const snap = snapshot.networks[net];
  const live = !!st.data && !st.isPlaceholderData && !st.isError;
  const realmStates = [prod, drill, canary].map((q) => (q.data ? q.data.state : q.isError ? 'error' : 'loading'));
  const deployed = realmStates.filter((s) => s === 'ok').length;
  const realmsKnown = realmStates.every((s) => s === 'ok' || s === 'not-deployed');
  return {
    height: st.data?.height ?? snap.height ?? null,
    chainId: st.data?.chainId ?? snap.chainId ?? '',
    heightSource: (live ? 'LIVE' : 'RECORDED') as 'LIVE' | 'RECORDED',
    snapshotAt: snapshot.capturedAt,
    deployed, realmsKnown,
    drill, prod, canary, thieves,
  };
}
