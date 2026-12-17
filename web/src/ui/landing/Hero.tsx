import { ArrowDown, ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NETWORKS } from '../../chain/networks';
import { Count, Rise, Tag } from '../bits';
import { useNet } from '../NetContext';
import { KeyPlate } from './KeyPlate';
import { Backdrop, OptionalArt } from '../fx/Backdrop';
import { HEX } from '../fx/palette';
import type { useLive } from './useLive';
import { PROOF_ACCOUNT_URL, PROOF_FIRST, PROOF_LAST } from './mainnetProof';

export function Hero({ live }: { live: ReturnType<typeof useLive> }) {
  const { net } = useNet();
  const d = live.vault.data;
  const refused = d?.state === 'ok' && d.data.thieves !== undefined
    ? <Tag kind="LIVE"><Count to={d.data.thieves} /> in the Hall of Thieves</Tag>
    : d?.state === 'not-deployed'
      ? <Tag kind="PENDING">coalvault not on {net === 'testnet' ? 'Testnet' : 'Mainnet'} yet</Tag>
      : <Tag kind="ILLUSTRATION">How each attempt ends</Tag>;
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
          <Rise as="h1" id="hero-h" immediate className="cm-display" text={'If your key leaks,\nsealed coins stay.'} />
          <a className="cm-proofstrip" href={PROOF_ACCOUNT_URL} target="_blank" rel="noreferrer noopener" aria-label="Live on gno.land Mainnet: open the proof account on gno.land">
            <span className="cm-proofstrip__live"><i className="cm-pulse" aria-hidden />Live on gno.land Mainnet (gnoland-1)</span>
            <span className="cm-proofstrip__facts">
              <span><b>1.5 real GNOT</b> at stake</span>
              <span>Thief had the real key, sealed first, <b className="cm-proofstrip__zero">got 0 GNOT</b></span>
              <span className="cm-mono">Blocks {PROOF_FIRST}–{PROOF_LAST}</span>
            </span>
            <span className="cm-proofstrip__go">See it on gno.land<ExternalLink size={13} aria-hidden /></span>
          </a>
          <p className="cm-hero__sub">Seal your account with one transaction. From then on your wallet key alone cannot take your vault coins out, not for a thief and not for a quantum computer. If a thief seals first, your seed phrase takes the account back.</p>
          <div className="cm-hero__doors">
            <a className="cm-btn cm-btn--primary" href="#mainnet-proof"><span>See the Mainnet Proof</span><ArrowDown size={18} className="cm-go" aria-hidden /></a>
            <Link className="cm-btn" to="/practice"><span>Try No-Wallet Practice (Onyx Testnet)</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
          </div>
          <div className="cm-hero__status">
            {live.heightSource === 'LIVE' && live.height
              ? <><Tag kind="LIVE" title="Read from the RPC just now" /><span><b>{NETWORKS[net].label}</b>, block <b className="cm-num">{live.height.toLocaleString('en-US')}</b></span></>
              : <><Tag kind="WAIT">Syncing…</Tag><span><b>{NETWORKS[net].label}</b>, reading the latest block</span></>}
          </div>
        </div>
        <div className="cm-hero__visual"><KeyPlate refused={refused} /></div>
      </div>
    </section>
  );
}
