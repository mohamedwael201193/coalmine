import { useScroll } from 'framer-motion';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ByteField } from '../ByteField';
import { Arrow, Magnetic, Rise, Tag } from '../bits';
import { useArtefact } from '../../chain/queries';
import { useNet } from '../NetContext';
import { useLive } from './useLive';
import { NETWORKS } from '../../chain/networks';

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const { net } = useNet();
  const art = useArtefact(net);
  const live = useLive(net);
  const drill = live.drill.data;
  const drillText = !drill ? 'reading the drill vault' : drill.state === 'not-deployed' ? 'drill vault: not deployed yet' : `drill vault: ${drill.data.tripped ? 'tripped' : 'armed'}`;
  return (
    <section ref={ref} className="cm-hero cm-grain" id="top" aria-labelledby="hero-h">
      <ByteField art={art} progress={scrollYProgress} />
      <div className="cm-wrap cm-hero__wrap"><div className="cm-hero__copy">
        <Rise as="h1" immediate className="cm-display cm-h1" text={"My key is public.\nMy coins are not."} delay={0.15} />
        <p className="cm-lead" style={{ marginTop: 22 }}>
          The picture behind this line is a 32-byte private key, printed in full. A vault account holds real coins under it.
          Sign with that key and the realm refuses. Only the seed behind the key can move the money.
        </p>
        <div className="cm-hero__ctas">
          <Magnetic><Link className="cm-btn cm-btn--primary" to="/try"><span>Try to steal it</span><Arrow /></Link></Magnetic>
          <a className="cm-btn" href="#story"><span>See how it holds</span></a>
        </div>
        <div className="cm-hero__status" role="status">
          <Tag kind={live.heightSource} title={live.heightSource === 'RECORDED' ? `snapshot captured ${live.snapshotAt}` : 'fetched from the RPC on this visit'} />
          <span className="cm-mono">{NETWORKS[net].label} · block {live.height.toLocaleString('en-US')}</span>
          <span aria-hidden>·</span>
          <span className="cm-mono">{drillText}</span>
        </div>
      </div></div>
      <p className="cm-hero__caption">
        {art.source === 'live' ? <Tag kind="LIVE" /> : <Tag kind="RECORDED" title="Public BIP-32 test vector 1" />}
        <span>Bytes shown: {art.label}. Hover to read any byte.</span>
      </p>
      <h2 id="hero-h" className="cm-sr">Coalmine hero</h2>
    </section>
  );
}
