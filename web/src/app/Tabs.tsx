import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Notice, Skeleton, Tag } from '../ui/bits';
import { Actions } from './Actions';
import { useWallet } from './wallet';
import { useNet } from '../ui/NetContext';
import { useAccount, useCanary, useChainStatus, useDrillKey, useOverview, useRescues, useThieves } from '../chain/queries';
import { NETWORKS, NAMESPACE, realmPath, realmSourceUrl, realmUrl, type RealmKey } from '../chain/networks';
import { GNO_ADDR_RE, shorten, ugnotToGnot } from '../lib/format';
import type { VaultInstance } from '../chain/calls';
import { addressFromPub, pubFromPriv } from '../lib/signing';

export const markVisitedTry = () => { try { localStorage.setItem('coalmine.visitedTry', '1'); } catch { /* ignore */ } };
const visitedTry = () => { try { return localStorage.getItem('coalmine.visitedTry') === '1'; } catch { return false; } };

function NotDeployed({ realm }: { realm: RealmKey }) {
  const { net } = useNet();
  return (
    <Notice>
      <strong>Not deployed yet.</strong> {realmPath(realm)} does not exist on {NETWORKS[net].label}. Nothing is simulated in its place; this view fills in the block the realm lands.
    </Notice>
  );
}

function Stat({ label, value, tag, note }: { label: string; value: string; tag: 'LIVE' | 'RECORDED'; note?: string }) {
  return (
    <div className="cm-stat">
      <Tag kind={tag} />
      <div className="cm-stat__n">{value}</div>
      <div className="cm-muted" style={{ fontSize: 14 }}>{label}{note ? <><br />{note}</> : null}</div>
    </div>
  );
}

export function InstanceSwitch({ inst, setInst }: { inst: VaultInstance; setInst: (v: VaultInstance) => void }) {
  return (
    <div className="cm-seg" role="group" aria-label="Vault instance">
      <button aria-pressed={inst === 'vault'} onClick={() => setInst('vault')}>Vault</button>
      <button aria-pressed={inst === 'drillvault'} onClick={() => setInst('drillvault')}>Drill vault</button>
    </div>
  );
}

function StartHere() {
  const w = useWallet();
  const { net } = useNet();
  const vault = useOverview(net, 'vault');
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('coalmine.start') === 'off'; } catch { return false; } });
  const looked = (() => { try { return localStorage.getItem('coalmine.lookedUp') === '1'; } catch { return false; } })();
  const steps = [
    { done: !!w.session, text: 'Connect your Adena wallet', cta: <button className="cm-btn cm-btn--sm" onClick={w.connect} disabled={w.connecting}><span>{w.connecting ? 'Connecting...' : 'Connect Adena'}</span></button> },
    { done: looked, text: 'Look up an account by address', cta: <Link className="cm-btn cm-btn--sm" to="/app?tab=account"><span>Open lookup</span></Link> },
    { done: visitedTry(), text: 'Try to steal the drill key', cta: <Link className="cm-btn cm-btn--sm" to="/try"><span>Open the trial</span></Link> },
  ];
  const n = steps.filter((s) => s.done).length;
  if (hidden || n === 3 || vault.isLoading) return null;
  const firstOpen = steps.findIndex((s) => !s.done);
  return (
    <section className="cm-start" aria-label="Start here">
      <div className="cm-start__bar"><i style={{ width: `${(n / 3) * 100}%` }} /></div>
      {steps.map((s, i) => (
        <div key={s.text} className={`cm-start__row ${s.done ? 'is-done' : ''}`}>
          <span className="cm-start__n">{s.done ? '\u2713' : i + 1}</span>
          <span>{s.text}</span>
          {!s.done && i === firstOpen && s.cta}
        </div>
      ))}
      <div className="cm-start__row"><span className="cm-muted" style={{ flex: 1 }}>{n} of 3 done</span>
        <button className="cm-link" style={{ background: 'none', border: 0, cursor: 'pointer', minHeight: 36 }} onClick={() => { try { localStorage.setItem('coalmine.start', 'off'); } catch { /* ignore */ } setHidden(true); }}>Dismiss</button>
      </div>
    </section>
  );
}

export function OverviewTab({ inst, setInst }: { inst: VaultInstance; setInst: (v: VaultInstance) => void }) {
  const { net } = useNet();
  const st = useChainStatus(net);
  const q = useOverview(net, inst);
  const deployed = q.data?.state === 'ok';
  const ov = q.data?.state === 'ok' ? q.data.data : undefined;
  const dash = (v: unknown) => (v === undefined || v === null ? 'not in render' : String(v));
  return (
    <>
      <StartHere />
      <div className="cm-top"><InstanceSwitch inst={inst} setInst={setInst} /><span className="cm-mono cm-muted" style={{ fontSize: 13 }}>{NETWORKS[net].chainId} · block {st.data?.height.toLocaleString('en-US') ?? '...'}</span></div>
      {q.isLoading && <div className="cm-grid2"><Skeleton h={120} /><Skeleton h={120} /><Skeleton h={120} /></div>}
      {q.isError && <Notice tone="err">Could not read {realmPath(inst)} from {NETWORKS[net].rpc}. Retrying every 15 seconds.</Notice>}
      {q.data?.state === 'not-deployed' && <NotDeployed realm={inst} />}
      {ov && (
        <>
          <div className="cm-grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            <Stat tag="LIVE" label="Trip status" value={ov.tripped === undefined ? 'not in render' : ov.tripped ? 'Tripped' : 'Armed'} note={ov.tripHeight ? `trip height ${ov.tripHeight}` : undefined} />
            <Stat tag="LIVE" label="Held by the vault" value={ov.totalUgnot === undefined ? 'not in render' : `${ugnotToGnot(ov.totalUgnot)} GNOT`} />
            <Stat tag="LIVE" label="Accounts" value={dash(ov.accounts)} />
            <Stat tag="LIVE" label="Pending outflows" value={ov.pendingUgnot === undefined ? 'not in render' : `${ugnotToGnot(ov.pendingUgnot)} GNOT`} />
            <Stat tag="LIVE" label="Thief attempts" value={dash(ov.thieves)} />
            <Stat tag="LIVE" label="Rescues" value={dash(ov.rescues)} />
            <Stat tag="LIVE" label="Fully backed" value={ov.backed === undefined ? 'not in render' : ov.backed ? 'Yes' : 'NO'} note={ov.liabilitiesUgnot === undefined ? undefined : `owed ${ugnotToGnot(ov.liabilitiesUgnot)} GNOT`} />
            <Stat tag="LIVE" label="Timing (blocks)" value={ov.settleDelay === undefined ? 'not in render' : `W ${ov.settleDelay}`} note={ov.commitAge === undefined ? undefined : `commit age ${ov.commitAge}, dispute window ${ov.disputeWindow ?? '?'}`} />
          </div>
          <details className="cm-panel" style={{ marginTop: 18 }} open>
            <summary className="cm-panel__h" style={{ cursor: 'pointer', minHeight: 52 }}>What the realm says <Tag kind="LIVE" /></summary>
            <div className="cm-panel__b"><pre className="cm-pre">{ov.raw}</pre>
              <p className="cm-note"><a className="cm-link" href={realmUrl(net, inst)} target="_blank" rel="noreferrer noopener">Open on gnoweb</a> · <a className="cm-link" href={realmSourceUrl(net, inst)} target="_blank" rel="noreferrer noopener">Read the source</a></p>
            </div>
          </details>
        </>
      )}
      <h2 className="cm-display cm-h3" style={{ margin: '32px 0 14px' }}>Act</h2>
      <Actions inst={inst} deployed={!!deployed} />
    </>
  );
}

export function AccountTab({ inst, setInst }: { inst: VaultInstance; setInst: (v: VaultInstance) => void }) {
  const { net } = useNet();
  const w = useWallet();
  const [input, setInput] = useState('');
  const [addr, setAddr] = useState<string | null>(null);
  const q = useAccount(net, inst, addr);
  const key = useDrillKey(net);
  const valid = GNO_ADDR_RE.test(input);
  const view = q.data?.state === 'ok' ? q.data.data : undefined;
  const pub = key.data?.state === 'ok' ? key.data.data?.published : undefined;
  const derived = (() => { try { return pub?.privHex ? addressFromPub(pubFromPriv(pub.privHex)) : undefined; } catch { return undefined; } })();
  return (
    <>
      <div className="cm-top"><InstanceSwitch inst={inst} setInst={setInst} /></div>
      <form className="cm-panel cm-panel__b" onSubmit={(e) => { e.preventDefault(); if (valid) { setAddr(input); try { localStorage.setItem('coalmine.lookedUp', '1'); } catch { /* ignore */ } } }}>
        <div className="cm-field"><label htmlFor="lookup">Account address</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input id="lookup" className="cm-input" style={{ flex: '1 1 22rem' }} value={input} onChange={(e) => setInput(e.target.value.trim())} placeholder="g1..." spellCheck={false} aria-invalid={!!input && !valid} />
            <button className="cm-btn cm-btn--primary" disabled={!valid}><span>Look up</span></button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {w.session && <button type="button" className="cm-btn cm-btn--sm" onClick={() => setInput(w.session!.address)}><span>Use my wallet</span></button>}
          {derived && inst === 'drillvault' && <button type="button" className="cm-btn cm-btn--sm" onClick={() => setInput(derived)}><span>Use the drill account</span></button>}
        </div>
      </form>
      <div style={{ marginTop: 18 }}>
        {!addr && <p className="cm-muted">Enter an address to read its balance, pending requests and binding from {realmPath(inst)}.</p>}
        {addr && q.isLoading && <Skeleton h={90} />}
        {q.isError && <Notice tone="err">Could not read the account. {(q.error as Error).message}</Notice>}
        {q.data?.state === 'not-deployed' && <NotDeployed realm={inst} />}
        {view && (
          <div className="cm-panel">
            <div className="cm-panel__h"><span className="cm-mono cm-break">{view.address}</span><Tag kind="LIVE" /></div>
            <div className="cm-panel__b">
              <dl className="cm-kv">
                <dt>Vault balance</dt><dd className="cm-mono">{view.balanceUgnot === undefined ? 'not in render' : `${ugnotToGnot(view.balanceUgnot)} GNOT`}</dd>
                <dt>Bound to a rescue</dt><dd>{view.bound === undefined ? 'not in render' : view.bound ? 'Yes' : 'No'}</dd>
                <dt>Pending requests</dt><dd className="cm-mono">{view.pending === undefined ? 'not in render' : `${view.pending}${view.pendingUgnot !== undefined ? ` (${ugnotToGnot(view.pendingUgnot)} GNOT)` : ''}`}</dd>
                {view.binding && <><dt>Binding</dt><dd className="cm-mono">{view.binding.kind} proof, {view.binding.final ? 'final' : 'provisional'} until block {view.binding.finalHeight}</dd></>}
                {view.attempts !== undefined && <><dt>Thief attempts</dt><dd className="cm-mono">{view.attempts} ({view.refusedValid ?? 0} with the valid key, all refused)</dd></>}
                {view.exists === false && <><dt>Record</dt><dd>No record for this address in this vault.</dd></>}
                {view.published?.privHex && <><dt>Published key</dt><dd className="cm-mono cm-break">{view.published.privHex}</dd></>}
              </dl>
              <details style={{ marginTop: 14 }}><summary style={{ cursor: 'pointer', minHeight: 32 }}>Raw realm render</summary><pre className="cm-pre">{view.raw}</pre></details>
            </div>
          </div>
        )}
      </div>
      <h2 className="cm-display cm-h3" style={{ margin: '32px 0 14px' }}>Act on this account</h2>
      <Actions inst={inst} deployed={q.data?.state !== 'not-deployed'} defaultTo={addr ?? undefined} />
    </>
  );
}

export function ThievesTab({ inst, setInst }: { inst: VaultInstance; setInst: (v: VaultInstance) => void }) {
  const { net } = useNet();
  const q = useThieves(net, inst);
  const rows = q.data?.state === 'ok' ? [...q.data.data].reverse() : [];
  return (
    <>
      <div className="cm-top"><InstanceSwitch inst={inst} setInst={setInst} /><Tag kind="LIVE" /></div>
      {q.isLoading && <Skeleton h={160} />}
      {q.isError && <Notice tone="err">Could not read the Hall of Thieves. Retrying every 15 seconds.</Notice>}
      {q.data?.state === 'not-deployed' && <NotDeployed realm={inst} />}
      {q.data?.state === 'ok' && (rows.length === 0
        ? <div className="cm-empty"><h3 className="cm-display cm-h3">No attempts yet.</h3><p className="cm-muted" style={{ margin: 0 }}>Every thief who signs with the published key lands here with a reason. <Link className="cm-link" to="/try">Be the first</Link>.</p></div>
        : <div className="cm-panel cm-scroll-x"><table className="cm-table"><thead><tr><th>Block</th><th>Caller</th><th>Result</th><th>Target</th></tr></thead><tbody>
          {rows.map((t, i) => (<tr key={i}><td>{t.height ?? '--'}</td><td className="cm-break">{shorten(t.caller, 14, 8)}</td><td>{t.reason}</td><td className="cm-break">{t.account ? shorten(t.account, 10, 6) : '--'}</td></tr>))}
        </tbody></table></div>)}
    </>
  );
}

export function RescuesTab({ inst, setInst }: { inst: VaultInstance; setInst: (v: VaultInstance) => void }) {
  const { net } = useNet();
  const q = useRescues(net, inst);
  const rows = q.data?.state === 'ok' ? [...q.data.data].reverse() : [];
  return (
    <>
      <div className="cm-top"><InstanceSwitch inst={inst} setInst={setInst} /><Tag kind="LIVE" /></div>
      {q.isLoading && <Skeleton h={160} />}
      {q.isError && <Notice tone="err">Could not read the rescue log. Retrying every 15 seconds.</Notice>}
      {q.data?.state === 'not-deployed' && <NotDeployed realm={inst} />}
      {q.data?.state === 'ok' && (rows.length === 0
        ? <div className="cm-empty"><h3 className="cm-display cm-h3">No rescues yet.</h3><p className="cm-muted" style={{ margin: 0 }}>A rescue appears here once an owner commits, claims with the xpub reveal, and the account is bound.</p></div>
        : <div className="cm-panel cm-scroll-x"><table className="cm-table"><thead><tr><th>Block</th><th>Account</th><th>Proof</th><th>Commit block</th><th>Voided</th></tr></thead><tbody>
          {rows.map((r, i) => (<tr key={i}><td>{r.height ?? '--'}</td><td className="cm-break">{r.account ? shorten(r.account, 14, 8) : '--'}</td><td>{r.status}</td><td>{r.commitHeight ?? '--'}</td><td>{r.voided ?? '--'}</td></tr>))}
        </tbody></table></div>)}
    </>
  );
}

export function CanaryTab() {
  const { net } = useNet();
  const q = useCanary(net);
  const c = q.data?.state === 'ok' ? q.data.data : undefined;
  return (
    <>
      <div className="cm-top"><h2 className="cm-display cm-h3" style={{ margin: 0 }}>Canary</h2><Tag kind="LIVE" /></div>
      <p className="cm-muted" style={{ maxWidth: '62ch', marginTop: 0 }}>The canary escrows a bounty on a challenge secp256k1 account nobody knows a key for. If someone signs for it, the curve is broken and the production vault trips.</p>
      {q.isLoading && <Skeleton h={120} />}
      {q.isError && <Notice tone="err">Could not read the canary. Retrying every 15 seconds.</Notice>}
      {q.data?.state === 'not-deployed' && <NotDeployed realm="canary" />}
      {q.data?.state === 'ok' && (
        <div className="cm-panel"><div className="cm-panel__b">
          <dl className="cm-kv">
            <dt>Challenge address</dt><dd className="cm-mono cm-break">{c?.address ?? 'not in render'}</dd>
            <dt>Escrow</dt><dd className="cm-mono">{c?.escrowUgnot === undefined ? 'not in render' : `${ugnotToGnot(c.escrowUgnot)} GNOT`}</dd>
            <dt>Status</dt><dd>{c?.demonstrated === undefined ? 'not in render' : c.demonstrated ? `Sung at block ${c.tripHeight ?? '?'}: the production vault is tripped` : 'Silent: nobody has signed with S1'}</dd>
          </dl>
          <details style={{ marginTop: 14 }} open><summary style={{ cursor: 'pointer', minHeight: 32 }}>What the realm says</summary><pre className="cm-pre">{q.data.data.raw}</pre></details>
          <p className="cm-note"><a className="cm-link" href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">Read the canary source</a> · namespace <span className="cm-mono">{shorten(NAMESPACE, 8, 6)}</span></p>
        </div></div>
      )}
    </>
  );
}
