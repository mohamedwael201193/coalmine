import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useArtefact } from '../../chain/queries';
import { NETWORKS } from '../../chain/networks';
import { Count, Rise, Tag } from '../bits';
import { useNet } from '../NetContext';
import { KeyPlate } from './KeyPlate';
import type { useLive } from './useLive';

export function Hero({ live }: { live: ReturnType<typeof useLive> }) {
  const { net } = useNet();
  const art = useArtefact(net);
  const d = live.drill.data;
  const refused = d?.state === 'ok' && d.data.thieves !== undefined
    ? <Tag kind="LIVE"><Count to={d.data.thieves} /> refused so far</Tag>
    : d?.state === 'not-deployed'
      ? <Tag kind="WAIT">Drill vault not on {net === 'testnet' ? 'Testnet' : 'Mainnet'} yet</Tag>
      : <Tag kind="ILLUSTRATION">How each attempt ends</Tag>;
  return (
    <section className="cm-hero" data-dark aria-labelledby="hero-h">
      <div className="cm-wrap cm-hero__grid">
        <div className="cm-hero__copy">
          <Rise as="h1" id="hero-h" immediate className="cm-display" text={'My key is public.\nMy coins are not.'} />
          <p className="cm-hero__sub">A Gno.land vault where the private key is published, and signing with it still moves nothing.</p>
          <div className="cm-hero__doors">
            <Link className="cm-btn cm-btn--primary" to="/try"><span>Try to steal it (no wallet)</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
            <Link className="cm-btn" to="/app">Open the app</Link>
          </div>
          <div className="cm-hero__status">
            <Tag kind={live.heightSource} title={live.heightSource === 'RECORDED' ? `Snapshot ${live.snapshotAt}` : 'Read from the RPC just now'} />
            <span><b>{NETWORKS[net].label}</b>, block {live.height ? <b className="cm-num">{live.height.toLocaleString('en-US')}</b> : '…'}</span>
          </div>
        </div>
        <div className="cm-hero__visual">
          <KeyPlate art={art} refused={refused} />
        </div>
      </div>
    </section>
  );
}
