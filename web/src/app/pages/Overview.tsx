import { Link } from 'react-router-dom';
import { ArrowRight, ScrollText } from 'lucide-react';
import { useWallet } from '../wallet';
import { lastTx } from '../useTx';
import { DataState, PageHead, RawRender, Stat, notInRender } from '../common';
import { usedCount, useSealView } from '../sealkit';
import { ThievesTable } from './Activity';
import { Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useChainStatus, useSealOverview, useThieves, useVaultAccount, useVaultOverview, useWindows } from '../../chain/queries';
import { NETWORKS, blocksToWords, txUrl } from '../../chain/networks';
import { shorten, ugnotToGnot } from '../../lib/format';

function Journey() {
  const w = useWallet();
  const { net } = useNet();
  const a = w.session?.address;
  const v = useSealView(a);
  const acc = useVaultAccount(net, a);
  const bal = acc.data?.state === 'ok' ? acc.data.data.balanceUgnot : 0n;
  const sealed = !!v.s?.bound;
  const final = !!v.s?.final;
  const steps = [
    { t: 'Connect your Adena wallet', s: 'The app reads and signs with the wallet you already use.', done: !!a },
    { t: 'Seal your account', s: 'One click. 24 new recovery words are made in your browser.', done: sealed, to: '/app/seal', cta: 'Seal' },
    { t: 'Wait until the seal is final', s: v.left !== undefined ? `${v.left.toLocaleString('en-US')} blocks to go (${blocksToWords(v.left, v.spb.seconds)}). Your seed phrase can still overturn a thief's seal until then.` : 'Until then your seed phrase can overturn a thief\'s seal.', done: final, to: '/app/seal', cta: 'See the seal' },
    { t: 'Deposit GNOT into the vault', s: 'These are the coins a seal protects.', done: bal > 0n, to: '/app/vault/deposit', cta: 'Deposit' },
  ];
  const now = steps.findIndex((x) => !x.done);
  return (
    <section className="cm-card cm-journey" aria-labelledby="j-h" style={{ '--n': steps.length } as React.CSSProperties}>
      <div className="cm-card__h"><h2 id="j-h">{now < 0 ? 'Done: your key leaks, your coins stay' : `Next: ${steps[now].t.charAt(0).toLowerCase()}${steps[now].t.slice(1)}`}</h2><span className="cm-muted cm-num">{steps.filter((x) => x.done).length} of {steps.length} done</span></div>
      <div className="cm-journey__bar" aria-hidden>{steps.map((x, i) => <i key={x.t} className={x.done ? 'is-done' : i === now ? 'is-now' : ''} />)}</div>
      <ol className="cm-journey__steps">
        {steps.map((x, i) => (
          <li key={x.t} className={`cm-journey__step ${x.done ? 'is-done' : i === now ? 'is-now' : ''}`}>
            <span className="cm-journey__n" aria-hidden>{x.done ? '✓' : i + 1}</span>
            <div><div className="cm-journey__t">{x.t}{x.done && <span className="cm-sr"> (done)</span>}</div><div className="cm-journey__s">{x.s}</div></div>
            {i === now && (i === 0
              ? (w.restoring ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" disabled>Checking your wallet</button>
                : w.installed ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
                  : <a className="cm-btn cm-btn--primary cm-btn--sm" href="https://adena.app" target="_blank" rel="noreferrer noopener">Get Adena</a>)
              : <Link className="cm-btn cm-btn--primary cm-btn--sm" to={x.to!}>{x.cta}<ArrowRight size={18} aria-hidden className="cm-go" /></Link>)}
          </li>
        ))}
      </ol>
      {w.error && <div style={{ padding: '0 clamp(18px, 2.4vw, 28px) 18px' }}><Notice tone="err" role="alert">{w.error}</Notice></div>}
      {v.s?.final && 63 - usedCount(v.s.leafMask & ((1n << 63n) - 1n)) <= 8 && (
        <div style={{ padding: '0 clamp(18px, 2.4vw, 28px) 18px' }}><Notice tone="err">Few one-time keys are left. <Link to="/app/renew">Renew your keys</Link> before the last one is used.</Notice></div>
      )}
    </section>
  );
}

export default function Overview() {
  const { net } = useNet();
  const w = useWallet();
  const st = useChainStatus(net);
  const win = useWindows(net);
  const q = useVaultOverview(net);
  const so = useSealOverview(net);
  const th = useThieves(net);
  const sv = so.data?.state === 'ok' ? so.data.data : undefined;
  const last = lastTx();
  const g = (v?: bigint) => (v === undefined ? notInRender : `${ugnotToGnot(v)} GNOT`);
  return (
    <>
      <PageHead title="Overview" sub={<>Your vault on {NETWORKS[net].label}. Every number here is read from the chain{st.data?.height ? <>, block <span className="cm-num">{st.data.height.toLocaleString('en-US')}</span></> : null}.</>} />
      <Journey />
      {last && last.net === net && (!last.addr || last.addr === w.session?.address) && (
        <p className="cm-muted" style={{ margin: '14px 2px 0', fontSize: 15 }}>Your last transaction here: {last.title.toLowerCase()}{last.height ? ` at block ${Number(last.height).toLocaleString('en-US')}` : ''}, <a href={txUrl(net, last.hash)} target="_blank" rel="noreferrer noopener" className="cm-mono">{shorten(last.hash, 8, 6)}</a></p>
      )}
      <h2 className="cm-display cm-h3" style={{ margin: '36px 0 14px' }}>The vault right now</h2>
      <DataState q={q} realm="vault" rows={2}>
        {(ov) => (
          <>
            <div className="cm-grid cm-grid--stats">
              <Stat label="Quantum alarm" value={ov.tripped === undefined ? notInRender : ov.tripped ? 'Raised' : 'Quiet'} sub={ov.tripped ? `Raised at block ${ov.tripHeight?.toLocaleString('en-US') ?? '?'}: someone signed for the canary` : 'Nobody has broken the canary key; withdrawals pay out normally'} />
              <Stat label="Held by the vault" value={g(ov.bankUgnot)} />
              <Stat label="Waiting to settle" value={g(ov.pendingUgnot)} />
              <Stat label="Fully backed" value={ov.backed === undefined ? notInRender : ov.backed ? 'Yes' : 'No'} sub={ov.liabilitiesUgnot !== undefined ? `Owed ${ugnotToGnot(ov.liabilitiesUgnot)} GNOT` : undefined} />
              <Stat label="Hall of Thieves" value={ov.thieves ?? notInRender} sub="Refused and logged, nothing moved" />
              <Stat label="Sealed accounts" value={sv?.sealed ?? notInRender} sub={sv ? `${sv.events ?? '?'} seal events, ${sv.leavesUsed ?? '?'} keys burned` : undefined} />
              <Stat label="Seal final after" value={`${win.K.toLocaleString('en-US')} blocks`} sub="for a key seal" />
              <Stat label="Settle delay" value={`${win.W.toLocaleString('en-US')} blocks`} />
            </div>
            <RawRender raw={ov.raw} realm="vault" />
          </>
        )}
      </DataState>
      <section className="cm-card" style={{ marginTop: 28 }}>
        <div className="cm-card__h"><h2>Latest refused thefts</h2>{th.data?.state === 'ok' ? <Tag kind="LIVE" /> : <Tag kind="WAIT" />}</div>
        {th.data?.state === 'ok' && th.data.data.length > 0 ? <ThievesTable rows={th.data.data.slice(0, 5)} /> : <div className="cm-card__pad"><p className="cm-muted" style={{ margin: 0 }}>{th.data?.state === 'not-deployed' ? `Fills in once coalvault is on ${NETWORKS[net].label}.` : th.isLoading ? 'Reading the Hall of Thieves' : 'No one has tried yet.'}</p></div>}
        <div className="cm-card__foot"><Link className="cm-btn cm-btn--sm" to="/app/activity/thieves"><ScrollText size={18} aria-hidden />All entries</Link></div>
      </section>
    </>
  );
}
