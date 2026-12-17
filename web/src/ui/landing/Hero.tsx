import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { Rise } from '../bits';
import { useNet } from '../NetContext';
import { KeyPlate } from './KeyPlate';
import { Backdrop, OptionalArt } from '../fx/Backdrop';
import { HEX } from '../fx/palette';
import type { useLive } from './useLive';

export function Hero({ live }: { live: ReturnType<typeof useLive> }) {
  const { net } = useNet();
  const label = net === 'testnet' ? 'Onyx testnet' : 'Gno.land Mainnet';
  const isLive = live.heightSource === 'LIVE' && !!live.height;
  return (
    <section className="cm-hero" data-dark aria-labelledby="hero-h">
      <OptionalArt src="/art/hero-shaft.webp" srcSet="/art/hero-shaft-960.webp 960w, /art/hero-shaft.webp 1916w" sizes="100vw" eager className="cm-hero__art" />
      <Backdrop kind="glitch" className="cm-hero__fx" props={{
        characters: '0123456789abcdef', glitchColors: [HEX.canary, HEX.onCoal], baseColor: HEX.onCoalMute, baseOpacity: 0.09,
        fontSize: 15, spacing: 0.7, density: 0.8, glitchAmount: 0.3, speed: 0.55, cursorRadius: 160, clickEffect: 'burst', edgeFade: 0.15,
      }} />
      <div className="cm-hero__scrim" aria-hidden />
      <div className="cm-wrap cm-hero__grid">
        <div className="cm-hero__copy">
          <a className="cm-eyebrow" href="#mainnet-proof">
            <i className="cm-eyebrow__dot" aria-hidden />
            <span>Mainnet · 1.5 GNOT defended · 0 paid to thief</span>
          </a>
          <Rise as="h1" id="hero-h" immediate className="cm-display" text={'If your key leaks,\nsealed coins stay.'} />
          <p className="cm-hero__sub">Seal your Gno.land account once. Even a stolen key cannot empty your vault.</p>
          <div className="cm-hero__doors">
            <Link className="cm-btn cm-btn--primary" to="/app"><span>Open the app</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
            <Link className="cm-btn" to="/practice">Try without a wallet</Link>
          </div>
          <p className="cm-hero__meta">
            <a className="cm-hero__proof" href="#mainnet-proof">See Mainnet proof <ArrowDown size={15} aria-hidden /></a>
            <span className="cm-hero__sep" aria-hidden>·</span>
            <span>100% on-chain, no backend</span>
            <span className="cm-hero__sep" aria-hidden>·</span>
            <span className="cm-hero__live">
              <i className={isLive ? 'cm-pulse' : 'cm-eyebrow__dot cm-eyebrow__dot--wait'} aria-hidden />
              {isLive
                ? <span>Live · {label} block <b className="cm-num">{live.height!.toLocaleString('en-US')}</b></span>
                : <span>Syncing… · {label}</span>}
            </span>
          </p>
        </div>
        <div className="cm-hero__visual"><KeyPlate /></div>
      </div>
    </section>
  );
}
