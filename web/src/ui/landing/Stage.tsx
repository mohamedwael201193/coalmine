import { Link } from 'react-router-dom';
import { Arrow, Rise, Skeleton, Tag } from '../bits';
import { Lattice } from '../Lattice';
import { useNet } from '../NetContext';
import { useThieves } from '../../chain/queries';
import { NETWORKS } from '../../chain/networks';
import { shorten } from '../../lib/format';

export function Stage() {
  const { net } = useNet();
  const q = useThieves(net, 'drillvault');
  const rows = q.data?.state === 'ok' ? q.data.data.slice(-7).reverse() : [];
  return (
    <section className="cm-stage cm-section" data-dark aria-labelledby="stage-h">
      <Lattice variant="dark" intensity={0.9} />
      <div className="cm-wrap cm-stage__in">
        <div>
          <Rise as="h2" className="cm-display cm-h2" text="Try to steal it." />
          <p id="stage-h" className="cm-lead" style={{ marginTop: 18 }}>
            No wallet needed. The drill account's key is on the page. Your browser signs a withdrawal with it, and the vault answers on chain. You are the thief.
          </p>
          <div style={{ marginTop: 28 }}>
            <Link className="cm-btn cm-btn--amber" to="/try"><span>Open the trial</span><Arrow /></Link>
          </div>
        </div>
        <div className="cm-term" role="log" aria-label="Hall of Thieves, latest entries">
          <div className="cm-term__bar"><span>hall of thieves · {NETWORKS[net].label}</span><Tag kind="LIVE" /></div>
          <div className="cm-term__body">
            {q.isLoading && <><Skeleton h={16} /><Skeleton h={16} w="80%" /><Skeleton h={16} w="60%" /></>}
            {q.isError && <div className="cm-term__row"><span>error</span><span>RPC unreachable. Retrying every 15 s.</span></div>}
            {q.data?.state === 'not-deployed' && (
              <div className="cm-term__row"><span>status</span><span>drillvault is not deployed on this network yet. Entries appear here the block the first attempt lands.</span></div>
            )}
            {q.data?.state === 'ok' && rows.length === 0 && <div className="cm-term__row"><span>status</span><span>No attempts yet. The first thief gets the first line.</span></div>}
            {rows.map((t, i) => (
              <div className="cm-term__row" key={i}>
                <span>{t.height ? `#${t.height}` : '--'}</span>
                <span>{shorten(t.caller, 10, 6)} <span className="cm-term__ok">{t.reason}</span></span>
              </div>
            ))}
            <div><span className="cm-caret" aria-hidden /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
