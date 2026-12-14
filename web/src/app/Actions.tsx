import { useState } from 'react';
import { Arrow, Notice } from '../ui/bits';
import { useWallet } from './wallet';
import { ReviewSheet } from './ReviewSheet';
import * as calls from '../chain/calls';
import type { CallSpec, VaultInstance } from '../chain/calls';
import { GNO_ADDR_RE, gnotToUgnot, ugnotToGnot } from '../lib/format';
import { isHex } from '../lib/hex';
import { commitHash } from '../lib/commit';
import { txUrl } from '../chain/networks';
import { useNet } from '../ui/NetContext';
import { useQueryClient } from '@tanstack/react-query';

export function Actions({ inst, deployed, defaultTo }: { inst: VaultInstance; deployed: boolean; defaultTo?: string }) {
  const w = useWallet();
  const { net } = useNet();
  const qc = useQueryClient();
  const [spec, setSpec] = useState<CallSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ hash?: string; msg?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [dep, setDep] = useState('1');
  const [reqTo, setReqTo] = useState(defaultTo ?? '');
  const [reqAmt, setReqAmt] = useState('1');
  const [settleId, setSettleId] = useState('');
  const [commitH, setCommitH] = useState('');
  const [cl, setCl] = useState({ addr: defaultTo ?? '', pub33: '', chain32: '', index: '0', root32: '', salt32: '' });

  const blocked = !deployed ? 'This realm is not deployed on the selected network yet.' : !w.session ? 'Connect Adena to sign.' : null;
  const depU = gnotToUgnot(dep), reqU = gnotToUgnot(reqAmt);
  const claimOk = GNO_ADDR_RE.test(cl.addr) && isHex(cl.pub33, 33) && isHex(cl.chain32, 32) && /^\d+$/.test(cl.index) && isHex(cl.root32, 32) && isHex(cl.salt32, 32);

  async function confirm() {
    if (!spec) return;
    setBusy(true); setErr(null); setDone(null);
    try {
      const r = await w.send(spec);
      setDone({ hash: r.hash, msg: r.message });
      qc.invalidateQueries();
      setSpec(null);
    } catch (e) { setErr((e as Error).message); setSpec(null); } finally { setBusy(false); }
  }

  return (
    <div>
      {blocked && (
        <div style={{ marginBottom: 14 }}>
          <Notice>
            {blocked}{' '}
            {deployed && !w.session && (w.installed
              ? <button className="cm-link" style={{ background: 'none', border: 0, cursor: 'pointer', minHeight: 32 }} onClick={w.connect}>Connect Adena</button>
              : <a className="cm-link" href="https://adena.app" target="_blank" rel="noreferrer noopener">Get the Adena wallet</a>)}
          </Notice>
        </div>
      )}
      {err && <div style={{ marginBottom: 14 }}><Notice tone="err">{err}</Notice></div>}
      {done && (
        <div style={{ marginBottom: 14 }}>
          <Notice tone="ok">
            Adena accepted the call.{' '}
            {done.hash ? <>Transaction <a className="cm-link cm-mono cm-break" href={txUrl(net, done.hash)} target="_blank" rel="noreferrer noopener">{done.hash}</a>.</> : (done.msg ?? '')}
          </Notice>
        </div>
      )}

      <Row title="Deposit GNOT" open>
        <div className="cm-field"><label htmlFor="dep">Amount in GNOT</label><input id="dep" className="cm-input" inputMode="decimal" value={dep} onChange={(e) => setDep(e.target.value)} /></div>
        <button className="cm-btn cm-btn--primary" disabled={!!blocked || !depU || depU <= 0n} onClick={() => depU && setSpec(calls.deposit(inst, depU, ugnotToGnot(depU)))}><span>Review deposit</span><Arrow /></button>
      </Row>
      <Row title="Request a withdrawal">
        <div className="cm-field"><label htmlFor="rto">Pay to</label><input id="rto" className="cm-input" value={reqTo} onChange={(e) => setReqTo(e.target.value.trim())} spellCheck={false} /></div>
        <div className="cm-field"><label htmlFor="ramt">Amount in GNOT</label><input id="ramt" className="cm-input" inputMode="decimal" value={reqAmt} onChange={(e) => setReqAmt(e.target.value)} /></div>
        <button className="cm-btn" disabled={!!blocked || !GNO_ADDR_RE.test(reqTo) || !reqU || reqU <= 0n} onClick={() => reqU && setSpec(calls.request(inst, reqTo, reqU, ugnotToGnot(reqU)))}><span>Review request</span><Arrow /></button>
      </Row>
      <Row title="Settle a pending request">
        <div className="cm-field"><label htmlFor="sid">Request id</label><input id="sid" className="cm-input" inputMode="numeric" value={settleId} onChange={(e) => setSettleId(e.target.value.trim())} /></div>
        <button className="cm-btn" disabled={!!blocked || !/^\d+$/.test(settleId)} onClick={() => setSpec(calls.settle(inst, settleId))}><span>Review settle</span><Arrow /></button>
      </Row>
      <Row title="Commit to a claim">
        <p className="cm-muted" style={{ marginTop: 0, fontSize: 14 }}>Paste the 32-byte commit hash the offline CLI printed. It reveals nothing.</p>
        <div className="cm-field"><label htmlFor="ch">Commit hash (64 hex characters)</label><input id="ch" className="cm-input" value={commitH} onChange={(e) => setCommitH(e.target.value.trim())} spellCheck={false} /></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="cm-btn cm-btn--sm" type="button" disabled={!claimOk} title={claimOk ? '' : 'Fill the Claim fields below first'} onClick={() => { try { setCommitH(commitHash(cl.addr, cl.root32, cl.salt32, cl.pub33, cl.chain32)); } catch { /* lengths already validated */ } }}><span>Compute from the Claim fields</span></button>
          <button className="cm-btn" disabled={!!blocked || !isHex(commitH, 32)} onClick={() => setSpec(calls.commit(inst, commitH))}><span>Review commit</span><Arrow /></button>
        </div>
      </Row>
      <Row title="Claim an account (xpub reveal)">
        <p className="cm-muted" style={{ marginTop: 0, fontSize: 14 }}>Needs a commit at least 5 blocks old. Values come from the offline rescue CLI.</p>
        {([['addr', 'Account address'], ['pub33', 'pub33 (66 hex)'], ['chain32', 'chain32 (64 hex)'], ['index', 'Index'], ['root32', 'Lamport root32 (64 hex)'], ['salt32', 'salt32 (64 hex)']] as const).map(([k, l]) => (
          <div className="cm-field" key={k}><label htmlFor={`cl-${k}`}>{l}</label><input id={`cl-${k}`} className="cm-input" value={cl[k]} spellCheck={false} onChange={(e) => setCl({ ...cl, [k]: e.target.value.trim() })} /></div>
        ))}
        <button className="cm-btn" disabled={!!blocked || !claimOk} onClick={() => setSpec(calls.claim(inst, cl))}><span>Review claim</span><Arrow /></button>
      </Row>
      {spec && <ReviewSheet spec={spec} busy={busy} onConfirm={confirm} onCancel={() => !busy && setSpec(null)} />}
    </div>
  );
}

function Row({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="cm-panel" open={open} style={{ marginBottom: 10 }}>
      <summary className="cm-panel__h" style={{ cursor: 'pointer', minHeight: 52 }}>{title}</summary>
      <div className="cm-panel__b">{children}</div>
    </details>
  );
}
