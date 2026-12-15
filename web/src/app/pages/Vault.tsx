import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTx, type Verify } from '../useTx';
import { useWallet } from '../wallet';
import { DataState, InstanceSwitch, PageHead, SubTabs, notInRender, useInst, useInstSearch } from '../common';
import { Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useAccount, useChainStatus, useDrillKey, useOverview, useQrcSeal } from '../../chain/queries';
import { qrender } from '../../chain/rpc';
import { parseThieves } from '../../chain/parse';
import { Link } from 'react-router-dom';
import * as calls from '../../chain/calls';
import { GNO_ADDR_RE, gnotToUgnot, ugnotToGnot } from '../../lib/format';
import { addressFromPub, pubFromPriv } from '../../lib/signing';
import { realmPath, type NetId } from '../../chain/networks';
import { shorten } from '../../lib/format';

const TABS = [
  { id: 'deposit', label: 'Deposit' },
  { id: 'withdraw', label: 'Withdraw' },
  { id: 'settle', label: 'Settle' },
  { id: 'lookup', label: 'Look up an account' },
];

/** Why the sign button is off, in one line, with the fix next to it. */
function Gate({ deployed }: { deployed: boolean | undefined }) {
  const w = useWallet();
  const [inst] = useInst();
  if (deployed === false) return <p className="cm-act__blocked">{realmPath(inst)} is not on this network yet, so there is nothing to sign against.</p>;
  if (!w.session) {
    return (
      <p className="cm-act__blocked">
        Signing needs Adena.{' '}
        {w.restoring
          ? <span>Checking your wallet</span>
          : w.installed
            ? <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
            : <a href="https://adena.app" target="_blank" rel="noreferrer noopener">Get the Adena wallet</a>}
      </p>
    );
  }
  return null;
}

function useCanSign() {
  const w = useWallet();
  const { net } = useNet();
  const [inst] = useInst();
  const ov = useOverview(net, inst);
  const deployed = ov.data ? ov.data.state === 'ok' : undefined;
  return { ok: !!w.session && deployed !== false, deployed };
}

function Amount({ id, value, set }: { id: string; value: string; set: (v: string) => void }) {
  const u = gnotToUgnot(value);
  const bad = value !== '' && (!u || u <= 0n);
  return (
    <div className="cm-field">
      <label className="cm-label" htmlFor={id}>Amount in GNOT</label>
      <input id={id} className="cm-input" inputMode="decimal" value={value} onChange={(e) => set(e.target.value.trim())} aria-invalid={bad} aria-describedby={`${id}-h`} />
      <div className="cm-amounts" role="group" aria-label="Quick amounts">
        {['1', '5', '10'].map((a) => <button key={a} type="button" className="cm-chip" aria-pressed={value === a} onClick={() => set(a)}>{a} GNOT</button>)}
      </div>
      <p id={`${id}-h`} className={`cm-hint ${bad ? 'cm-hint--bad' : ''}`}>{bad ? 'Enter a positive amount, up to 6 decimal places.' : '1 GNOT is 1,000,000 ugnot.'}</p>
    </div>
  );
}

function Deposit() {
  const [inst] = useInst();
  const tx = useTx('Deposited');
  const can = useCanSign();
  const [v, setV] = useState('1');
  const u = gnotToUgnot(v);
  return (
    <section className="cm-card" aria-labelledby="dep-h">
      <div className="cm-card__h"><h2 id="dep-h">Deposit GNOT</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Deposit()</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>The coins are credited to your wallet address inside {realmPath(inst).split('/').pop()}. Sign with your master key; session keys are refused.</p>
        <Amount id="dep" value={v} set={setV} />
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!can.ok || !u || u <= 0n || tx.busy} onClick={() => u && tx.review(calls.deposit(inst, u, ugnotToGnot(u)))}>Review the deposit<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <Gate deployed={can.deployed} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

/**
 * After a Request lands, read the Hall of Thieves: a sealed account (or a tripped vault) returns 0 without aborting, so
 * Adena shows a success either way. The realm's own record decides what the page says.
 */
function requestVerify(net: NetId, caller: string | undefined): Verify {
  return async (spec, res) => {
    if (!caller || !res.height) return undefined;
    const ai = await qrender(net, realmPath(spec.realm), 'ai');
    const row = parseThieves('', ai).find((t) => t.source === 'request' && t.caller === caller && t.height === Number(res.height));
    if (!row) return { word: 'Requested', sub: `Pending. It settles after the delay unless the account is sealed first. Block ${Number(res.height).toLocaleString('en-US')}` };
    return { word: 'Refused and logged', sub: `Hall of Thieves #${row.seq}: ${row.reason}. Nothing moved.` };
  };
}

function SealBanner({ address }: { address?: string }) {
  const { net } = useNet();
  const s = useQrcSeal(net, address);
  const v = s.data?.state === 'ok' ? s.data.data : undefined;
  if (!address || !v) return null;
  if (!v.bound) return <div className="cm-sunk">Your wallet is <b>not sealed</b> in coalqrc. A request from it waits out the delay and then pays, unless you <Link to="/app/seal">seal the account</Link> first.</div>;
  return (
    <Notice tone="ok">
      <b>Your wallet is sealed in coalqrc</b> ({v.kind} proof, {v.final ? `final since block ${v.finalHeight}` : `provisional until block ${v.finalHeight}`}). A curve-key Request from it is refused: it moves nothing, returns 0 and writes a Hall of Thieves row under your address. That is what a thief holding your key would get. Try it.
    </Notice>
  );
}

function Withdraw() {
  const [inst] = useInst();
  const w = useWallet();
  const { net } = useNet();
  const tx = useTx('Requested', requestVerify(net, w.session?.address));
  const can = useCanSign();
  const [to, setTo] = useState('');
  const [v, setV] = useState('1');
  const u = gnotToUgnot(v);
  const badTo = to !== '' && !GNO_ADDR_RE.test(to);
  return (
    <section className="cm-card" aria-labelledby="wd-h">
      <div className="cm-card__h"><h2 id="wd-h">Request a withdrawal</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Request(to, amount)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>A request waits out the settle delay before anyone can settle it. If the account is sealed in coalqrc first, or the vault trips, Settle voids it and the coins stay. Up to 8 can wait per account.</p>
        <SealBanner address={w.session?.address} />
        <div className="cm-field">
          <label className="cm-label" htmlFor="wd-to">Pay to</label>
          <div className="cm-row">
            <input id="wd-to" className="cm-input" value={to} placeholder="g1..." spellCheck={false} onChange={(e) => setTo(e.target.value.trim())} aria-invalid={badTo} aria-describedby="wd-to-h" />
            {w.session && <button type="button" className="cm-btn cm-btn--sm" onClick={() => setTo(w.session!.address)}>Use my wallet</button>}
          </div>
          <p id="wd-to-h" className={`cm-hint ${badTo ? 'cm-hint--bad' : ''}`}>{badTo ? 'A Gno address starts with g1 and has 40 characters.' : 'Any Gno address.'}</p>
        </div>
        <Amount id="wd" value={v} set={setV} />
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!can.ok || !GNO_ADDR_RE.test(to) || !u || u <= 0n || tx.busy} onClick={() => u && tx.review(calls.request(inst, to, u, ugnotToGnot(u)))}>Review the request<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <Gate deployed={can.deployed} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

function Settle() {
  const [inst] = useInst();
  const { net } = useNet();
  const w = useWallet();
  const tx = useTx('Settled', async (spec) => {
    const r = await qrender(net, realmPath(spec.realm), `outflow/${spec.args[0]}`);
    const status = (r.match(/\| Status \| ([^|]+) \|/) ?? [])[1]?.trim();
    const reason = (r.match(/\| Reason \| ([^|]+) \|/) ?? [])[1]?.trim();
    if (status && /void/i.test(status)) return { word: 'Voided', sub: `${reason ?? 'voided'}. The coins stayed in the vault.` };
    if (status && /paid/i.test(status)) return { word: 'Paid', sub: `Request #${spec.args[0]} paid out.` };
    return undefined;
  });
  const can = useCanSign();
  const [id, setId] = useState('');
  const acc = useAccount(net, inst, w.session?.address ?? null);
  const ov = useOverview(net, inst);
  const delay = ov.data?.state === 'ok' ? ov.data.data.settleDelay : undefined;
  const view = acc.data?.state === 'ok' ? acc.data.data : undefined;
  const bad = id !== '' && !/^\d+$/.test(id);
  const st = useChainStatus(net);
  const h = st.data?.height;
  return (
    <section className="cm-card" aria-labelledby="st-h">
      <div className="cm-card__h"><h2 id="st-h">Settle a request</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Settle(id)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>Settling pays a request once {delay !== undefined ? `${delay} blocks have` : 'the settle delay has'} passed. If the account was sealed in coalqrc in the meantime, or the vault has tripped, settling voids the request and the coins return to the balance. Anyone may settle.</p>
        {view && <div className="cm-sunk">Your wallet has <b className="cm-num">{view.pending ?? 0}</b> request{view.pending === 1 ? '' : 's'} waiting{view.pendingUgnot !== undefined ? <>, <span className="cm-num">{ugnotToGnot(view.pendingUgnot)}</span> GNOT in total</> : null}.</div>}
        {view?.pendingList && view.pendingList.length > 0 && (
          <div className="cm-scroll-x">
            <table className="cm-table">
              <caption className="cm-sr">Your waiting requests</caption>
              <thead><tr><th scope="col">Id</th><th scope="col">To</th><th scope="col">Amount</th><th scope="col">Settleable from</th><th scope="col"><span className="cm-sr">Action</span></th></tr></thead>
              <tbody>
                {view.pendingList.map((o) => {
                  const left = h !== undefined ? o.settleHeight - h : undefined;
                  return (
                    <tr key={o.id}>
                      <td className="cm-num">{o.id}</td>
                      <td className="cm-mono">{shorten(o.to, 8, 5)}</td>
                      <td className="cm-num">{ugnotToGnot(o.amountUgnot)} GNOT</td>
                      <td className="cm-num">{o.settleHeight.toLocaleString('en-US')}{left !== undefined && left > 0 ? ` (in ${left} blocks)` : ''}</td>
                      <td><button type="button" className="cm-btn cm-btn--sm" onClick={() => setId(String(o.id))}>Use this id</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="cm-field">
          <label className="cm-label" htmlFor="st-id">Request id</label>
          <input id="st-id" className="cm-input" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.trim())} aria-invalid={bad} aria-describedby="st-id-h" style={{ maxWidth: '16rem' }} />
          <p id="st-id-h" className={`cm-hint ${bad ? 'cm-hint--bad' : ''}`}>{bad ? 'The id is a whole number.' : 'The number Request returned, or pick one above. A settle before the delay is refused by the realm.'}</p>
        </div>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!can.ok || !/^\d+$/.test(id) || tx.busy} onClick={() => tx.review(calls.settle(inst, id))}>Review the settle<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <Gate deployed={can.deployed} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

function Lookup() {
  const { net } = useNet();
  const [inst] = useInst();
  const w = useWallet();
  const [input, setInput] = useState('');
  const [addr, setAddr] = useState<string | null>(null);
  const q = useAccount(net, inst, addr);
  const key = useDrillKey();
  const pub = key.data?.state === 'ok' ? key.data.data?.published : undefined;
  const drill = (() => { try { return pub?.privHex ? addressFromPub(pubFromPriv(pub.privHex)) : undefined; } catch { return undefined; } })();
  const valid = GNO_ADDR_RE.test(input);
  const g = (v?: bigint) => (v === undefined ? notInRender : `${ugnotToGnot(v)} GNOT`);
  return (
    <>
      <section className="cm-card" aria-labelledby="lk-h">
        <div className="cm-card__h"><h2 id="lk-h">Look up an account</h2></div>
        <form className="cm-card__pad cm-act" onSubmit={(e) => { e.preventDefault(); if (valid) setAddr(input); }}>
          <div className="cm-field">
            <label className="cm-label" htmlFor="lk">Account address</label>
            <div className="cm-row">
              <input id="lk" className="cm-input" value={input} placeholder="g1..." spellCheck={false} onChange={(e) => setInput(e.target.value.trim())} aria-invalid={!!input && !valid} />
              <button className="cm-btn cm-btn--primary" disabled={!valid}>Look up</button>
            </div>
          </div>
          {(w.session || (drill && inst === 'drillvault')) && (
            <div className="cm-amounts">
              {w.session && <button type="button" className="cm-chip" onClick={() => setInput(w.session!.address)}>My wallet</button>}
              {drill && inst === 'drillvault' && <button type="button" className="cm-chip" onClick={() => setInput(drill)}>The drill account</button>}
            </div>
          )}
        </form>
      </section>
      <div className="cm-gap">
        {!addr && <p className="cm-muted">Balance, waiting requests and the coalqrc seal are read from {realmPath(inst)}.</p>}
        {addr && (
          <DataState q={q} realm={inst} rows={1}>
            {(v) => (
              <section className="cm-card">
                <div className="cm-card__h"><h2 className="cm-mono cm-break" style={{ fontSize: 16 }}>{v.address}</h2><Tag kind="LIVE" /></div>
                <div className="cm-card__pad">
                  {v.exists === false && <Notice>This vault has no record for this address yet.</Notice>}
                  <dl className="cm-kv" style={{ marginTop: v.exists === false ? 16 : 0 }}>
                    <dt>Vault balance</dt><dd className="cm-mono">{g(v.balanceUgnot)}</dd>
                    <dt>Waiting requests</dt><dd className="cm-mono">{v.pending === undefined ? notInRender : `${v.pending}${v.pendingUgnot !== undefined ? ` (${ugnotToGnot(v.pendingUgnot)} GNOT)` : ''}`}</dd>
                    <dt>Sealed in coalqrc</dt><dd>{v.bound === undefined ? notInRender : v.bound ? 'Yes' : 'No'}</dd>
                    {v.binding && <><dt>Seal</dt><dd className="cm-mono">{v.binding.kind} proof, {v.binding.final ? `final since block ${v.binding.finalHeight}` : `provisional until block ${v.binding.finalHeight}`}</dd></>}
                    {v.leavesUsed !== undefined && <><dt>Lamport leaves used</dt><dd className="cm-mono">{v.leavesUsed}</dd></>}
                    {v.attempts !== undefined && <><dt>Refused and logged</dt><dd className="cm-mono">{v.attempts}{v.refusedValid !== undefined ? ` (${v.refusedValid} signed with the real key)` : ''}</dd></>}
                    {v.published?.privHex && <><dt>Published private key</dt><dd className="cm-mono cm-break">{v.published.privHex}</dd></>}
                  </dl>
                  <details className="cm-raw" style={{ marginTop: 14 }}><summary>What the realm says, word for word</summary><pre className="cm-code">{v.raw}</pre></details>
                </div>
              </section>
            )}
          </DataState>
        )}
      </div>
    </>
  );
}

export default function Vault() {
  const { tab = 'deposit' } = useParams();
  const s = useInstSearch();
  if (!TABS.some((t) => t.id === tab)) return <Navigate to={`/app/vault/deposit${s}`} replace />;
  return (
    <>
      <PageHead title="Vault" sub="Put coins in, ask for them back, and settle once the delay has passed." aside={<InstanceSwitch />} />
      <SubTabs base="/app/vault" tabs={TABS} current={tab} />
      {tab === 'deposit' && <Deposit />}
      {tab === 'withdraw' && <Withdraw />}
      {tab === 'settle' && <Settle />}
      {tab === 'lookup' && <Lookup />}
    </>
  );
}
