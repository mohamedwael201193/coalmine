import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { PageHead, Stat } from '../common';
import { Code, Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useTipJar, useTipJarAccount } from '../../chain/queries';
import { qrender } from '../../chain/rpc';
import { parseTipJarAccount } from '../../chain/parse';
import * as calls from '../../chain/calls';
import { NETWORKS, realmPath, realmUrl, txUrl } from '../../chain/networks';
import { GNO_ADDR_RE, gnotToUgnot, ugnotToGnot } from '../../lib/format';
import { GateLine, SealState, useSendGate } from '../sealkit';
import { GetTool, ToolSteps } from './Seal';

const IMPORT = `import (
  "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc"
)

// Take tips only for accounts with a final Quantum Recovery Commit.
if !coalqrc.IsSealed(to) { panic("recipient has no final seal in coalqrc") }

// Release funds only on a one-time Lamport proof, checked and burned by coalqrc:
if err := coalqrc.Authorize(cross(cur), addr, leaf, "withdraw:<to>:<amount>",
    sigHex, otherHex, pathShaHex, pathKecHex); err != nil {
    panic(err)
}`;

export default function TipJar() {
  const { net } = useNet();
  const w = useWallet();
  const jar = useTipJar(net);
  const deployed = jar.data ? jar.data.state === 'ok' : undefined;
  const g = useSendGate('tipjar', deployed);
  const [to, setTo] = useState('');
  const [amt, setAmt] = useState('0.1');
  const toOk = GNO_ADDR_RE.test(to);
  const acct = useTipJarAccount(net, toOk ? to : null);
  const a = acct.data?.state === 'ok' ? acct.data.data : undefined;
  const ug = gnotToUgnot(amt);
  const amtOk = ug !== null && ug > 0n;
  const notFinal = toOk && a && !(a.sealed && a.final);
  const why = g.why ?? (notFinal ? (a!.sealed ? 'This account is sealed but not final yet. The tip jar takes tips only for a final seal.' : 'This account has no seal in coalqrc. The tip jar refuses a tip to an unsealed account, so this page does not send one.') : null);
  const tx = useTx('Tipped', async () => {
    const r = parseTipJarAccount(await qrender(net, realmPath('tipjar'), `account/${to}`));
    return { word: 'Tipped', sub: `${to.slice(0, 10)}… now has ${r.waitingUgnot !== undefined ? ugnotToGnot(r.waitingUgnot) : '?'} GNOT waiting.` };
  });
  const d = jar.data?.state === 'ok' ? jar.data.data : undefined;
  return (
    <>
      <PageHead title="Tip jar" sub="A second consumer of coalqrc, in 122 lines of Gno. Anyone can tip a sealed account. The owner withdraws only with a one-time Lamport signature, so a stolen curve key cannot empty the jar." />
      <div className="cm-grid cm-grid--stats">
        <Stat label="Tipped, all time" value={d?.tippedUgnot !== undefined ? `${ugnotToGnot(d.tippedUgnot)} GNOT` : '…'} />
        <Stat label="Withdrawn, all time" value={d?.withdrawnUgnot !== undefined ? `${ugnotToGnot(d.withdrawnUgnot)} GNOT` : '…'} />
        <Stat label="Owed to jars" value={d?.owedUgnot !== undefined ? `${ugnotToGnot(d.owedUgnot)} GNOT` : '…'} />
        <Stat label="Realm bank" value={d?.bankUgnot !== undefined ? `${ugnotToGnot(d.bankUgnot)} GNOT` : '…'} sub={d?.height ? `block ${d.height.toLocaleString('en-US')}` : undefined} />
      </div>
      {jar.data?.state === 'not-deployed' && <Notice>coaltipjar is not on {NETWORKS[net].label} yet.</Notice>}

      <section className="cm-card" aria-labelledby="t-h">
        <div className="cm-card__h"><h2 id="t-h">Tip a sealed account</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coaltipjar.Tip(to)</span></div>
        <div className="cm-card__pad cm-act">
          <div className="cm-grid cm-grid--2" style={{ gap: '16px 20px' }}>
            <div className="cm-field" style={{ marginTop: 0 }}>
              <label className="cm-label" htmlFor="t-to">Recipient</label>
              <input id="t-to" className="cm-input" value={to} placeholder="g1…" spellCheck={false} onChange={(e) => setTo(e.target.value.trim())} aria-invalid={to !== '' && !toOk} aria-describedby="t-to-h" />
              <p id="t-to-h" className={`cm-hint ${to !== '' && !toOk ? 'cm-hint--bad' : ''}`}>{to !== '' && !toOk ? 'A g1 address.' : 'Needs a final seal in coalqrc.'}{w.session && !to && <> <button type="button" className="cm-linkbtn" onClick={() => setTo(w.session!.address)}>Use my address</button></>}</p>
            </div>
            <div className="cm-field" style={{ marginTop: 0 }}>
              <label className="cm-label" htmlFor="t-amt">Amount (GNOT)</label>
              <input id="t-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.trim())} aria-invalid={!amtOk} aria-describedby="t-amt-h" />
              <p id="t-amt-h" className={`cm-hint ${!amtOk ? 'cm-hint--bad' : ''}`}>{amtOk ? 'Sent with the call. A tip used about 7.5 million gas on Onyx.' : 'A positive amount, up to 6 decimals.'}</p>
            </div>
          </div>
          {toOk && <SealState address={to} compact />}
          {toOk && a && <div className="cm-sunk">Waiting in this jar: <b className="cm-num">{a.waitingUgnot !== undefined ? ugnotToGnot(a.waitingUgnot) : '0'}</b> GNOT <Tag kind="LIVE" /></div>}
          <div className="cm-act__go">
            <button type="button" className="cm-btn cm-btn--primary" disabled={!!why || !toOk || !amtOk || tx.busy} onClick={() => tx.review(calls.tip(to, ug!, amt))}>Review the tip<ArrowRight size={18} aria-hidden className="cm-go" /></button>
            <GateLine why={why} />
          </div>
          {tx.node}
        </div>
      </section>

      <section className="cm-card" aria-labelledby="tw-h">
        <div className="cm-card__h"><h2 id="tw-h">Withdraw</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coaltipjar.Withdraw (9 args)</span></div>
        <div className="cm-card__pad cm-act">
          <p style={{ margin: 0 }}>Tips wait here until the sealed owner takes them out with a one-time key. Nobody else can, not even with the account's old key.</p>
          <ToolSteps step={4} what="Move coins out, then 3 for the tip jar" last="Say where the coins go and how many. The tool finds your next unused one-time key on chain, shows the fee, and sends only after you type send." />
          <details className="cm-raw cm-card cm-card__pad"><summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Get the rescue tool</summary><div style={{ marginTop: 14 }}><GetTool /></div></details>
          <div className="cm-act__go">
            <button type="button" className="cm-btn" disabled aria-describedby="tw-why">Withdraw from this page</button>
            <span id="tw-why" className="cm-act__blocked">A wallet popup cannot carry the 34 KB proof, so the rescue tool sends the withdrawal from your computer.</span>
          </div>
          <details className="cm-raw cm-card cm-card__pad"><summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>With gnokey instead</summary><div className="cm-act" style={{ marginTop: 14 }}><Code text={`./rescue spend --account 0 --index 0 --consumer coaltipjar --to <g1 address> --amount <ugnot> --leaf <0..63> --out tx.json${net === 'mainnet' ? ' --chain-id gnoland-1' : ''}`} /></div></details>
          <p className="cm-muted" style={{ margin: 0 }}>Recorded on Onyx: a <a href={txUrl('testnet', 'rezyvyNBC1d6J2w9MIgxq2TwPDDCT9w6AdEuR3aq8yE=')} target="_blank" rel="noreferrer noopener">0.6 GNOT withdrawal</a>, its <a href={txUrl('testnet', 'tEVF9ac/OsKaZRPoHsGXwZmIv9iSyvNWr8d6Wl6oZHU=')} target="_blank" rel="noreferrer noopener">replay refused</a>, and a <a href={txUrl('testnet', '1MylvELrTSGOVbFSfpKgTHPYCk7b6It+cRKJsf/c4fg=')} target="_blank" rel="noreferrer noopener">tip to an unsealed account refused</a>. <Tag kind="RECORDED" /></p>
        </div>
      </section>

      <section className="cm-card" aria-labelledby="ti-h">
        <div className="cm-card__h"><h2 id="ti-h">Use coalqrc in your own realm</h2><Tag kind="LIVE">import</Tag></div>
        <div className="cm-card__pad cm-act">
          <p style={{ margin: 0 }}>The tip jar has no seal logic of its own. It asks coalqrc. Any realm can do the same and inherit every seal users already made. See <Link to="/app/seal/commit">Seal</Link> for the user side.</p>
          <Code text={IMPORT} />
          <p className="cm-muted" style={{ margin: 0 }}><a href={realmUrl(net, 'qrc', 'import')} target="_blank" rel="noreferrer noopener">coalqrc's own import page</a> lists the exact Authorize message format.</p>
        </div>
      </section>
    </>
  );
}
