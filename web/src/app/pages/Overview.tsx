import { Link } from 'react-router-dom';
import { ArrowRight, LifeBuoy, ScrollText, Stamp } from 'lucide-react';
import { useWallet } from '../wallet';
import { doneFuncs, lastTx } from '../useTx';
import { DataState, InstanceSwitch, PageHead, RawRender, Stat, notInRender, useInst, useInstSearch } from '../common';
import { Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useAccount, useChainStatus, useOverview, useQrcOverview, useQrcSeal, useThieves } from '../../chain/queries';
import { NETWORKS, txUrl } from '../../chain/networks';
import { shorten, ugnotToGnot } from '../../lib/format';
import { verdictLabel } from './Activity';

function Journey() {
  const w = useWallet();
  const { net } = useNet();
  const [inst] = useInst();
  const s = useInstSearch();
  const acc = useAccount(net, inst, w.session?.address ?? null);
  const view = acc.data?.state === 'ok' ? acc.data.data : undefined;
  const did = doneFuncs(net, w.session?.address);
  const seal = useQrcSeal(net, w.session?.address);
  const sealed = seal.data?.state === 'ok' && seal.data.data.bound;
  const th = useThieves(net, inst);
  const refused = th.data?.state === 'ok' && !!w.session && th.data.data.some((t) => t.source === 'request' && t.caller === w.session!.address);
  const hasBalance = (view?.balanceUgnot ?? 0n) > 0n;
  const hasPending = (view?.pending ?? 0) > 0;
  const steps = [
    { t: 'Connect your Adena wallet', n: 'Next: connect Adena', s: 'The app reads and signs with the wallet you already use.', done: !!w.session },
    { t: 'Deposit GNOT', n: 'Next: deposit GNOT', s: 'Coins go into the realm. Only Settle or a Lamport spend moves them out.', done: hasBalance || hasPending || did.includes('Deposit'), to: `/app/vault/deposit${s}`, cta: 'Deposit' },
    { t: 'Request a withdrawal', n: 'Next: request a withdrawal', s: 'The request waits out the settle delay, so a theft can be stopped in time.', done: hasPending || did.includes('Request'), to: `/app/vault/withdraw${s}`, cta: 'Request' },
    { t: 'Settle it', n: 'Next: settle the request', s: 'After the delay, settling pays the request out to the address you named.', done: did.includes('Settle'), to: `/app/vault/settle${s}`, cta: 'Settle' },
    { t: 'Seal your account', n: 'Next: seal your account', s: 'Commit, then Seal in coalqrc. Your seed now outranks your key.', done: !!sealed || did.includes('Seal'), to: '/app/seal/commit', cta: 'Seal' },
    { t: 'Request again, as a thief would', n: 'Next: request again, as a thief would', s: 'The same Request now moves nothing and lands in the Hall of Thieves under your address.', done: refused, to: `/app/vault/withdraw${s}`, cta: 'Request' },
  ];
  const now = steps.findIndex((x) => !x.done);
  return (
    <section className="cm-card cm-journey" aria-labelledby="j-h" style={{ '--n': steps.length } as React.CSSProperties}>
      <div className="cm-card__h">
        <h2 id="j-h">{now < 0 ? 'You have run the whole loop: your key works, your coins do not move' : steps[now].n}</h2>
        <span className="cm-muted cm-num">{steps.filter((x) => x.done).length} of {steps.length} done</span>
      </div>
      <div className="cm-journey__bar" aria-hidden>{steps.map((x, i) => <i key={x.t} className={x.done ? 'is-done' : i === now ? 'is-now' : ''} />)}</div>
      <ol className="cm-journey__steps">
        {steps.map((x, i) => (
          <li key={x.t} className={`cm-journey__step ${x.done ? 'is-done' : i === now ? 'is-now' : ''}`}>
            <span className="cm-journey__n" aria-hidden>{x.done ? '✓' : i + 1}</span>
            <div><div className="cm-journey__t">{x.t}{x.done && <span className="cm-sr"> (done)</span>}</div><div className="cm-journey__s">{x.s}</div></div>
            {i === now && (i === 0
              ? (w.restoring
                ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" disabled>Checking your wallet</button>
                : w.installed
                  ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
                  : <a className="cm-btn cm-btn--primary cm-btn--sm" href="https://adena.app" target="_blank" rel="noreferrer noopener">Get Adena</a>)
              : <Link className="cm-btn cm-btn--primary cm-btn--sm" to={x.to!}>{x.cta}<ArrowRight size={18} aria-hidden className="cm-go" /></Link>)}
          </li>
        ))}
      </ol>
      {w.error && <div style={{ padding: '0 clamp(18px, 2.4vw, 28px) 18px' }}><Notice tone="err" role="alert">{w.error}</Notice></div>}
    </section>
  );
}

function LastTx() {
  const { net } = useNet();
  const w = useWallet();
  const t = lastTx();
  if (!t || t.net !== net || (t.addr && t.addr !== w.session?.address)) return null;
  return (
    <p className="cm-muted" style={{ margin: '14px 2px 0', fontSize: 15 }}>
      Your last transaction here: {t.title.toLowerCase()}{t.height ? ` at block ${Number(t.height).toLocaleString('en-US')}` : ''},{' '}
      <a href={txUrl(net, t.hash)} target="_blank" rel="noreferrer noopener" className="cm-mono">{shorten(t.hash, 8, 6)}</a>
    </p>
  );
}

export default function Overview() {
  const { net } = useNet();
  const [inst] = useInst();
  const s = useInstSearch();
  const st = useChainStatus(net);
  const q = useOverview(net, inst);
  const th = useThieves(net, inst);
  const latest = th.data?.state === 'ok' ? [...th.data.data].reverse().slice(0, 3) : [];
  const qo = useQrcOverview(net);
  const qv = qo.data?.state === 'ok' ? qo.data.data : undefined;
  const g = (v?: bigint) => (v === undefined ? notInRender : `${ugnotToGnot(v)} GNOT`);
  return (
    <>
      <PageHead
        title="Overview"
        sub={<>Your vault on {NETWORKS[net].label}. Every number here is read from the chain{st.data?.height ? <>, block <span className="cm-num">{st.data.height.toLocaleString('en-US')}</span></> : null}.</>}
        aside={<InstanceSwitch />}
      />
      <Journey />
      <LastTx />

      <h2 className="cm-display cm-h3" style={{ margin: '36px 0 14px' }}>The vault right now</h2>
      <DataState q={q} realm={inst} rows={2}>
        {(ov) => (
          <>
            <div className="cm-grid cm-grid--stats">
              <Stat label="Trip status" value={ov.tripped === undefined ? notInRender : ov.tripped ? 'Tripped' : 'Armed'} sub={ov.tripped ? `Since block ${ov.tripHeight ?? '?'}` : 'Settles pay out normally'} />
              <Stat label="Held by the vault" value={g(ov.totalUgnot)} />
              <Stat label="Waiting to settle" value={g(ov.pendingUgnot)} />
              <Stat label="Fully backed" value={ov.backed === undefined ? notInRender : ov.backed ? 'Yes' : 'No'} sub={ov.liabilitiesUgnot !== undefined ? `Owed ${ugnotToGnot(ov.liabilitiesUgnot)} GNOT` : undefined} />
              <Stat label="Hall of Thieves" value={ov.thieves ?? notInRender} sub="Refused and logged, nothing moved" />
              <Stat label="Sealed in coalqrc" value={qv?.sealed ?? notInRender} sub={qv ? `${qv.sealEvents ?? '?'} seal events, ${qv.leavesUsed ?? '?'} leaves burned` : undefined} />
              <Stat label="Accounts" value={ov.accounts ?? notInRender} />
              <Stat label="Settle delay" value={ov.settleDelay === undefined ? notInRender : `${ov.settleDelay} blocks`} sub={qv?.D2 !== undefined ? `Seal final after ${qv.D2} blocks` : undefined} />
            </div>
            <RawRender raw={ov.raw} realm={inst} />
          </>
        )}
      </DataState>

      <div className="cm-grid cm-grid--2" style={{ marginTop: 28 }}>
        <section className="cm-card">
          <div className="cm-card__h"><h2>Latest refused thefts</h2>{th.data?.state === 'ok' ? <Tag kind="LIVE" /> : <Tag kind="WAIT" />}</div>
          <div className="cm-card__pad">
            {th.isLoading && <p className="cm-muted">Reading the Hall of Thieves</p>}
            {th.data?.state === 'not-deployed' && <p className="cm-muted">The Hall of Thieves fills in once this realm is on {NETWORKS[net].label}.</p>}
            {th.isError && !th.data && <p className="cm-muted">The node did not answer. The page asks again every 15 seconds.</p>}
            {th.data?.state === 'ok' && (latest.length === 0
              ? <p className="cm-muted">No one has tried yet. The first attempt lands here with its reason.</p>
              : <ul className="cm-steps-list" style={{ listStyle: 'none', padding: 0 }}>{latest.map((t, i) => (
                <li key={i} className="cm-row"><span className="cm-verdict cm-verdict--held">{verdictLabel(t)}</span><span className="cm-mono" style={{ fontSize: 14 }}>{shorten(t.caller, 8, 6)}</span>{t.height && <span className="cm-muted cm-num">block {t.height}</span>}</li>
              ))}</ul>)}
          </div>
          <div className="cm-card__foot"><Link className="cm-btn cm-btn--sm" to={`/app/activity/thieves${s}`}><ScrollText size={18} aria-hidden />All attempts</Link></div>
        </section>
        <section className="cm-card">
          <div className="cm-card__h"><h2>Seal before, or rescue after</h2></div>
          <div className="cm-card__pad">
            <p><b>Seal</b> if nothing has leaked: two transactions bind the account to your seed in coalqrc, and every vault that asks coalqrc refuses a curve-key Request from then on.</p>
            <p style={{ margin: 0 }}><b>Rescue</b> if the key already leaked and you never sealed: the seed still wins the race, voids the thief's waiting request, and moves the coins with a Lamport signature.</p>
          </div>
          <div className="cm-card__foot" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link className="cm-btn cm-btn--sm cm-btn--primary" to="/app/seal/commit"><Stamp size={18} aria-hidden />Seal</Link>
            <Link className="cm-btn cm-btn--sm" to={`/app/rescue/start${s}`}><LifeBuoy size={18} aria-hidden />Rescue</Link>
          </div>
        </section>
      </div>
    </>
  );
}
