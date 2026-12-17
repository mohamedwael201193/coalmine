import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { DataState, PageHead, SubTabs, Stat } from '../common';
import { GateLine, SealState, useSealView, useSendGate } from '../sealkit';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { WithdrawPanel } from '../withdraw';
import { Notice } from '../../ui/bits';
import * as calls from '../../chain/calls';
import { blocksToWords } from '../../chain/networks';
import { useChainStatus, useVaultAccount, useVaultOverview, useWindows } from '../../chain/queries';
import { useNet } from '../../ui/NetContext';
import { GNO_ADDR_RE, gnotToUgnot, shorten, ugnotToGnot } from '../../lib/format';

const TABS = [{ id: 'deposit', label: 'Deposit' }, { id: 'withdraw', label: 'Withdraw' }];

function Balances({ address }: { address: string }) {
  const { net } = useNet();
  const q = useVaultAccount(net, address, true);
  return (
    <DataState q={q} realm="vault" rows={1}>
      {(a) => (
        <div className="cm-grid cm-grid--stats">
          <Stat label="In the vault, free" value={`${ugnotToGnot(a.balanceUgnot)} GNOT`} />
          <Stat label="Waiting to settle" value={`${ugnotToGnot(a.pendingUgnot)} GNOT`} sub={`${a.pending.length} request${a.pending.length === 1 ? '' : 's'}`} />
          <Stat label="Refused thief requests" value={a.refused} sub="from your address, logged" />
        </div>
      )}
    </DataState>
  );
}

function Deposit() {
  const { net } = useNet();
  const ov = useVaultOverview(net);
  const g = useSendGate('vault', ov.data ? ov.data.state === 'ok' : undefined);
  const [amt, setAmt] = useState('1');
  const ug = gnotToUgnot(amt);
  const ok = ug !== null && ug > 0n;
  const tx = useTx('Deposited');
  const w = useWallet();
  const v = useSealView(w.session?.address, true);
  const unsealed = !!w.session && !!v.q.data && v.q.data.state === 'ok' && !(v.s && v.s.bound);
  const [anyway, setAnyway] = useState(false);
  return (
    <section className="cm-card cm-gap">
      <div className="cm-card__h"><h2>Deposit GNOT</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalvault.Deposit()</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>Coins in the vault leave only two ways: a normal withdrawal that waits, or, once you sealed, a signature from your 24 recovery words.</p>
        {unsealed && (
          <Notice tone="warn">
            <b>Seal first.</b> This account is not sealed, so anyone holding its key could ask for these coins, and the request pays after a short wait. Sealing takes one transaction. <Link to="/app/seal">Seal this account</Link>
            <label style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' }}><input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} /> Deposit without a seal anyway</label>
          </Notice>
        )}
        <div className="cm-field" style={{ marginTop: 0, maxWidth: 320 }}>
          <label className="cm-label" htmlFor="dp-amt">Amount (GNOT)</label>
          <input id="dp-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.trim())} aria-invalid={!ok} />
          <p className={`cm-hint ${!ok ? 'cm-hint--bad' : ''}`}>{ok ? 'Sent with the call.' : 'A positive amount, up to 6 decimals.'}</p>
        </div>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !ok || tx.busy || (unsealed && !anyway)} onClick={() => tx.review(calls.deposit('vault', ug!, amt))}>Review<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <GateLine why={g.why} />
        </div>
        <p className="cm-muted" style={{ margin: 0, fontSize: 14 }}>Gno.land locks a small storage deposit (about 0.32 GNOT) the first time an account writes to the vault. Treat it as spent (the chain only returns it if that storage is ever freed).</p>
        {tx.node}
      </div>
    </section>
  );
}

function Withdraw() {
  const { net } = useNet();
  const w = useWallet();
  const addr = w.session?.address;
  const win = useWindows(net);
  const st = useChainStatus(net);
  const v = useSealView(addr, true);
  const acct = useVaultAccount(net, addr, true);
  const a = acct.data?.state === 'ok' ? acct.data.data : undefined;
  const g = useSendGate('vault', v.notDeployed ? false : undefined);
  const [to, setTo] = useState(addr ?? '');
  const [amt, setAmt] = useState('');
  const ug = gnotToUgnot(amt);
  const toOk = GNO_ADDR_RE.test(to || addr || '');
  const tx = useTx('Done');
  if (!addr) return <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">Connect Adena to withdraw.</h3><GateLine why="Signing needs the Adena wallet." /></div>;
  const s = v.s;
  const secs = v.spb.seconds;
  return (
    <>
      <SealState address={addr} compact />
      {s?.bound && !s.final && (
        <Notice>Your account is sealed but the seal is not final yet. Coins cannot leave by recovery words until block {s.finalHeight.toLocaleString('en-US')}{v.left !== undefined ? ` (${v.left.toLocaleString('en-US')} blocks, ${blocksToWords(v.left, secs)})` : ''}. A normal withdrawal is already refused. If you did not make this seal, <Link to="/app/rescue">take it back</Link>.</Notice>
      )}
      {s?.bound && s.final && (
        <section className="cm-card cm-gap"><div className="cm-card__h"><h2>Withdraw with your recovery words</h2></div><div className="cm-card__pad">
          <Notice>Each withdrawal uses one one-time key, and each key signs one message only. Before the signature this page checks on chain that your words belong to this seal. A retry in this tab resends the same signed bytes; it never signs a key again.</Notice>
          <WithdrawPanel consumer="coalvault" addr={addr} seal={s} balanceUgnot={a?.balanceUgnot ?? 0n} />
        </div></section>
      )}
      {s && !s.bound && (
        <section className="cm-card cm-gap"><div className="cm-card__h"><h2>Normal withdrawal</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Request, then Settle</span></div><div className="cm-card__pad cm-act">
          <Notice>This account is not sealed, so a thief with your key could do exactly the same. A request waits {win.W.toLocaleString('en-US')} blocks ({blocksToWords(win.W, secs)}) and a seal made in that time voids it. <Link to="/app/seal">Seal first</Link>.</Notice>
          <div className="cm-field" style={{ marginTop: 0 }}>
            <label className="cm-label" htmlFor="rq-to">Pay to</label>
            <input id="rq-to" className="cm-input" value={to} spellCheck={false} onChange={(e) => setTo(e.target.value.trim())} />
          </div>
          <div className="cm-field" style={{ marginTop: 0, maxWidth: 320 }}>
            <label className="cm-label" htmlFor="rq-amt">Amount (GNOT)</label>
            <input id="rq-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.trim())} />
          </div>
          <div className="cm-act__go">
            <button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !toOk || !ug || ug <= 0n || tx.busy} onClick={() => tx.review(calls.request('vault', to || addr, ug!, amt, win.W))}>Review the request</button>
            <GateLine why={g.why} />
          </div>
          {a && a.pending.length > 0 && (
            <div className="cm-scroll-x"><table className="cm-table">
              <thead><tr><th>Id</th><th>To</th><th>Amount</th><th>Settleable from</th><th /></tr></thead>
              <tbody>{a.pending.map((o) => {
                const ready = !!st.data && st.data.height >= o.settleHeight;
                return (<tr key={o.id}><td className="cm-num">{o.id}</td><td className="cm-mono">{shorten(o.to, 8, 5)}</td><td>{ugnotToGnot(o.amountUgnot)} GNOT</td>
                  <td className="cm-num">{o.settleHeight.toLocaleString('en-US')}{st.data && !ready ? ` (${blocksToWords(o.settleHeight - st.data.height, secs)})` : ''}</td>
                  <td><button type="button" className="cm-btn cm-btn--sm" disabled={!ready || tx.busy} title={ready ? '' : 'Not ripe yet'} onClick={() => tx.review(calls.settle('vault', String(o.id)))}>Settle</button></td></tr>);
              })}</tbody>
            </table></div>
          )}
          {tx.node}
        </div></section>
      )}
    </>
  );
}

export default function Vault() {
  const { tab = 'deposit' } = useParams();
  const w = useWallet();
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/app/vault/deposit" replace />;
  return (
    <>
      <PageHead title="Vault" sub="Put GNOT in, take it out. After you seal, a thief with your key gets nothing and only your recovery words move the coins." />
      <SubTabs base="/app/vault" tabs={TABS} current={tab} />
      {w.session && <Balances address={w.session.address} />}
      {tab === 'deposit' ? <Deposit /> : <Withdraw />}
    </>
  );
}
