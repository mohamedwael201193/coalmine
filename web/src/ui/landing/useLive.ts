import { useCanary, useChainStatus, useDeployed, useSealOverview, useThieves, useVaultOverview, snapshot } from '../../chain/queries';
import type { NetId } from '../../chain/networks';

/** Everything the landing needs, each figure with its honest source. */
export function useLive(net: NetId) {
  const st = useChainStatus(net);
  const vault = useVaultOverview(net);
  const seal = useSealOverview(net);
  const canary = useCanary(net);
  const thieves = useThieves(net);
  const dep = useDeployed(net);
  const snap = snapshot.networks[net];
  const live = !!st.data && !st.isPlaceholderData && !st.isError;
  return {
    // Only a height the RPC just returned is shown; never an old snapshot that looks current.
    height: live ? st.data?.height ?? null : null,
    chainId: st.data?.chainId ?? snap.chainId ?? '',
    heightSource: (live ? 'LIVE' : 'RECORDED') as 'LIVE' | 'RECORDED',
    snapshotAt: snapshot.capturedAt,
    deployed: dep.deployed, realmsKnown: dep.known, realmCount: dep.total,
    vault, seal, canary, thieves,
  };
}
