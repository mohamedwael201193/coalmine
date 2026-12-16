import { useState } from 'react';
import { PageHead, DataState } from '../common';
import { GateLine, useSealView, useSendGate } from '../sealkit';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { WithdrawPanel } from '../withdraw';
import * as calls from '../../chain/calls';
import { useNet } from '../../ui/NetContext';
import { useTipsBalance } from '../../chain/queries';
import { GNO_ADDR_RE, gnotToUgnot, ugnotToGnot } from '../../lib/format';
import { realmSourceUrl } from '../../chain/networks';

export default function TipJar() {
  const { net } = useNet();
  const w = useWallet();
  const addr = w.session?.address;
  const bal = useTipsBalance(net, addr);
  const v = useSealView(addr, true);
  const [to, setTo] = useState('');
  const [amt, setAmt] = useState('0.1');
  const ug = gnotToUgnot(amt);
  const toAddr = to || addr || '';
  const ok = ug !== null && ug > 0n && GNO_ADDR_RE.test(toAddr);
  const g = useSendGate('tips', bal.data ? bal.data.state === 'ok' : undefined);
  const tx = useTx('Tipped');
  const mine = bal.data?.state === 'ok' ? bal.data.data : 0n;
  return (
    <>
      <PageHead title="Tip jar" sub="The smallest app built on coalseal: tips to a sealed account leave the jar only with that account's one-time signature." aside={<a className="cm-btn cm-btn--sm" href={realmSourceUrl(net, 'tips')} target="_blank" rel="noreferrer noopener">Read the source</a>} />
      <section className="cm-card cm-gap"><div className="cm-card__h"><h2>Send a tip</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coaltips.Tip()</span></div><div className="cm-card__pad cm-act">
        <div className="cm-field" style={{ marginTop: 0 }}><label className="cm-label" htmlFor="tp-to">To (a sealed account; empty means yourself)</label><input id="tp-to" className="cm-input" value={to} spellCheck={false} onChange={(e) => setTo(e.target.value.trim())} /></div>
        <div className="cm-field" style={{ marginTop: 0, maxWidth: 320 }}><label className="cm-label" htmlFor="tp-amt">Amount (GNOT)</label><input id="tp-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.trim())} /></div>
        <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !ok || tx.busy} onClick={() => tx.review(calls.tip(toAddr, ug!, amt))}>Review</button><GateLine why={g.why} /></div>
        {tx.node}
      </div></section>
      {addr && (
        <DataState q={bal} realm="tips" rows={1}>
          {() => (
            <section className="cm-card cm-gap"><div className="cm-card__h"><h2>Your jar: {ugnotToGnot(mine)} GNOT</h2></div><div className="cm-card__pad">
              {mine > 0n && v.s?.final ? <WithdrawPanel consumer="coaltips" addr={addr} seal={v.s} balanceUgnot={mine} /> : <p className="cm-muted" style={{ margin: 0 }}>{mine > 0n ? 'Your seal must be final before the jar can pay out.' : 'Nothing in your jar yet.'}</p>}
            </div></section>
          )}
        </DataState>
      )}
    </>
  );
}
