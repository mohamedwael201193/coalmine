import { useCanary, useChainStatus, useOverview, useQrcOverview, useThieves, useTipJar, snapshot } from '../../chain/queries';
import { CHAIN_PARAMS, DRILL_NET, type NetId } from '../../chain/networks';

/** Settle delay per network (coalcore3 parameter W). Shown as Recorded until a realm answers. */
export const SPEC_SETTLE: Record<NetId, number> = { testnet: CHAIN_PARAMS.testnet.W, mainnet: CHAIN_PARAMS.mainnet.W };

/** Everything the landing needs, each figure with its honest source. */
export function useLive(net: NetId) {
  const st = useChainStatus(net);
  const prod = useOverview(net, 'vault');
  const drill = useOverview(net, 'drillvault');
  const canary = useCanary(net);
  const qrc = useQrcOverview(net);
  const tipjar = useTipJar(net);
  const thieves = useThieves(net, 'vault');
  const snap = snapshot.networks[net];
  const live = !!st.data && !st.isPlaceholderData && !st.isError;
  // The drill is testnet only, so on mainnet it is not one of the realms this page counts.
  const counted = net === DRILL_NET ? [qrc, prod, drill, canary, tipjar] : [qrc, prod, canary, tipjar];
  const realmStates = counted.map((q) => (q.data ? q.data.state : q.isError ? 'error' : 'loading'));
  const deployed = realmStates.filter((s) => s === 'ok').length;
  const realmsKnown = realmStates.every((s) => s === 'ok' || s === 'not-deployed');
  return {
    height: st.data?.height ?? snap.height ?? null,
    chainId: st.data?.chainId ?? snap.chainId ?? '',
    heightSource: (live ? 'LIVE' : 'RECORDED') as 'LIVE' | 'RECORDED',
    snapshotAt: snapshot.capturedAt,
    deployed, realmsKnown, realmCount: realmStates.length,
    drill, prod, canary, qrc, tipjar, thieves,
  };
}
