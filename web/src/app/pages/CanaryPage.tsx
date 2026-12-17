import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { DataState, PageHead, RawRender, Stat, notInRender } from '../common';
import { useTx } from '../useTx';
import { GateLine, useSendGate } from '../sealkit';
import * as calls from '../../chain/calls';
import { gnotToUgnot } from '../../lib/format';
import { useNet } from '../../ui/NetContext';
import { useCanary } from "../../chain/queries";
import { realmSourceUrl } from '../../chain/networks';
import { shorten, ugnotToGnot } from '../../lib/format';

export default function CanaryPage() {
  const { net } = useNet();
  const q = useCanary(net);
  const deployed = q.data ? q.data.state === 'ok' : undefined;
  const g = useSendGate('canary', deployed);
  const [amt, setAmt] = useState('1');
  const ug = gnotToUgnot(amt);
  const amtOk = ug !== null && ug > 0n;
  const sung = q.data?.state === 'ok' && q.data.data.demonstrated === true;
  const why = g.why ?? (sung ? 'The canary has sung, so the bounty is closed.' : null);
  const tx = useTx('Funded');
  return (
    <>
      <PageHead
        title="Canary"
        sub="An account whose key nobody knows. Anyone can add a bounty to it; the amount held right now is shown below. Whoever signs for it would collect what is held, and the same signature trips the production vault."
        aside={<a className="cm-btn cm-btn--sm" href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">Read the canary source</a>}
      />
      <DataState q={q} realm="canary" rows={2}>
        {(c) => (
          <>
            <div className="cm-grid cm-grid--stats">
              <Stat label="Status" value={c.demonstrated === undefined ? notInRender : c.demonstrated ? 'Sung' : 'Silent'} sub={c.demonstrated ? `At block ${c.tripHeight?.toLocaleString('en-US') ?? '?'}; the production vault is tripped` : 'Nobody has signed for the challenge account'} />
              <Stat label="Bounty held" value={c.escrowUgnot === undefined ? notInRender : `${ugnotToGnot(c.escrowUgnot)} GNOT`} sub={c.funders !== undefined ? `From ${c.funders} funder${c.funders === 1 ? '' : 's'}` : undefined} />
              {c.paidOutUgnot !== undefined && <Stat label="Paid out" value={`${ugnotToGnot(c.paidOutUgnot)} GNOT`} sub={c.singer ? `To ${shorten(c.singer, 8, 6)}` : undefined} />}
            </div>
            <section className="cm-card cm-gap">
              <div className="cm-card__h"><h2>The challenge account</h2></div>
              <div className="cm-card__pad">
                <dl className="cm-kv">
                  <dt>Address</dt><dd className="cm-mono cm-break">{c.address ?? notInRender}</dd>
                  {c.pubHex && <><dt>Public key</dt><dd className="cm-mono cm-break">{c.pubHex}</dd></>}
                  {c.recipe && <><dt>How the key was made</dt><dd>{c.recipe}</dd></>}
                </dl>
              </div>
            </section>
            <section className="cm-card cm-gap" aria-labelledby="cf-h">
              <div className="cm-card__h"><h2 id="cf-h">Add to the bounty</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalcanary3.Fund()</span></div>
              <div className="cm-card__pad cm-act">
                <p style={{ margin: 0 }}>A bigger bounty is a louder alarm: anyone who breaks secp256k1 has a reason to claim it in public instead of draining accounts in silence.</p>
                <div className="cm-field" style={{ marginTop: 0, maxWidth: 320 }}>
                  <label className="cm-label" htmlFor="cf-amt">Amount (GNOT)</label>
                  <input id="cf-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.trim())} aria-invalid={!amtOk} aria-describedby="cf-amt-h" />
                  <p id="cf-amt-h" className={`cm-hint ${!amtOk ? 'cm-hint--bad' : ''}`}>{amtOk ? 'Sent with the call. It cannot be taken back.' : 'A positive amount, up to 6 decimals.'}</p>
                </div>
                <div className="cm-act__go">
                  <button type="button" className="cm-btn cm-btn--primary" disabled={!!why || !amtOk || tx.busy} onClick={() => tx.review(calls.fundCanary(ug!, amt))}>Review<ArrowRight size={18} aria-hidden className="cm-go" /></button>
                  <GateLine why={why} />
                </div>
                {tx.node}
              </div>
            </section>
            <RawRender raw={c.raw} realm="canary" />
          </>
        )}
      </DataState>
    </>
  );
}
