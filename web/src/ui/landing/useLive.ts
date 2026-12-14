import { useChainStatus, useOverview, useThieves, snapshot } from '../../chain/queries';
import type { NetId } from '../../chain/networks';

/** Everything the landing strip and hero line need, each with its honest source. */
export function useLive(net: NetId) {
  const st = useChainStatus(net);
  const drill = useOverview(net, 'drillvault');
  const prod = useOverview(net, 'vault');
  const thieves = useThieves(net, 'drillvault');
  const snap = snapshot.networks[net];
  const heightSource: 'LIVE' | 'RECORDED' = st.isPlaceholderData || st.isError || !st.data ? 'RECORDED' : 'LIVE';
  return {
    height: st.data?.height ?? snap.height ?? 0,
    chainId: st.data?.chainId ?? snap.chainId ?? '',
    heightSource,
    snapshotAt: snapshot.capturedAt,
    drill, prod, thieves,
  };
}
