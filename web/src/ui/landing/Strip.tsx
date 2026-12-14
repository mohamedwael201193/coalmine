import { Link } from 'react-router-dom';
import { Count, Tag, Skeleton } from '../bits';
import { useNet } from '../NetContext';
import { useLive } from './useLive';

export function Strip() {
  const { net } = useNet();
  const live = useLive(net);
  const dep = live.drill.data;
  const th = live.thieves.data;
  const thCount = th?.state === 'ok' ? th.data.length : null;
  const settle = net === 'testnet' ? { n: 30, note: 'about 105 seconds' } : { n: 1200, note: 'about 70 minutes' };
  const status = !dep ? null : dep.state === 'not-deployed' ? 'Not deployed yet' : dep.data.tripped ? 'Tripped' : 'Armed';
  return (
    <section className="cm-strip" aria-label="Live numbers">
      <div className="cm-strip__cell">
        <Tag kind={live.heightSource} title={live.heightSource === 'RECORDED' ? `snapshot ${live.snapshotAt}` : undefined} />
        <Count className="cm-strip__n" to={live.height} />
        <span className="cm-strip__l">Block height on {live.chainId || 'the chain'}</span>
      </div>
      <div className="cm-strip__cell">
        {thCount === null ? <Tag kind="LIVE">Live read</Tag> : <Tag kind="LIVE" />}
        {live.thieves.isLoading ? <Skeleton h={44} w="60%" /> : thCount === null ? <span className="cm-strip__n">None yet</span> : <Count className="cm-strip__n" to={thCount} />}
        <span className="cm-strip__l">{thCount === null ? 'Drill vault is not deployed on this network yet' : 'Attempts with the published key, all refused'}</span>
      </div>
      <div className="cm-strip__cell">
        <Tag kind="RECORDED" title="SPEC.md, vault constants" />
        <Count className="cm-strip__n" to={settle.n} />
        <span className="cm-strip__l">Settle delay in blocks, {settle.note}. A trip voids anything still waiting.</span>
      </div>
      <div className="cm-strip__cell">
        <Tag kind="LIVE" />
        {live.drill.isLoading ? <Skeleton h={44} w="70%" /> : <span className="cm-strip__n" style={{ fontSize: "clamp(1.8rem, 3vw, 2.6rem)" }}>{status ?? "Unreachable"}</span>}
        <span className="cm-strip__l">Drill vault state. <Link className="cm-link" to="/app">Open the dashboard</Link></span>
      </div>
    </section>
  );
}

export function StripNote() {
  return (
    <div className="cm-wrap">
      <p className="cm-note">
        Block height and drill state are read from the public RPC on this visit; if the RPC is cold the page shows its committed snapshot, tagged Recorded, with its capture time.
        Settle delay is a contract constant from the build spec. Attempt counts include any attempts the team made against the drill vault.
      </p>
    </div>
  );
}
