import { useState, type ReactNode } from 'react';
import { useWallet } from './wallet';
import { Notice, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useChainStatus, useCommitInfo, useQrcOverview, useQrcSeal } from '../chain/queries';
import { netLive, realmPath, realmUrl, type RealmKey } from '../chain/networks';
import { parsePasted, type Pasted } from '../lib/rescueArgs';
import { GNO_ADDR_RE, shorten } from '../lib/format';
import { isHex } from '../lib/hex';

/** Why a button that sends a transaction to `realm` is disabled right now, or null when it can send. */
export function useSendGate(realm: RealmKey, deployed: boolean | undefined) {
  const w = useWallet();
  const { net } = useNet();
  const why = !netLive(net)
    ? 'Mainnet is pending: the v3 realms are not recorded as live on gnoland-1 yet. Switch to Testnet to send.'
    : deployed === false
      ? `${realmPath(realm)} is not on this network yet.`
      : !w.session
        ? 'Signing needs the Adena wallet.'
        : null;
  return { ok: !why, why, w };
}

export function useQrcGate() {
  const { net } = useNet();
  const ov = useQrcOverview(net);
  const deployed = ov.data ? ov.data.state === 'ok' : undefined;
  return useSendGate('qrc', deployed);
}

export function GateLine({ why }: { why: string | null }) {
  const w = useWallet();
  if (!why) return null;
  return (
    <p className="cm-act__blocked">{why}{' '}
      {!w.session && why.startsWith('Signing') && (w.restoring
        ? <span>Checking your wallet</span>
        : w.installed
          ? <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
          : <a href="https://adena.app" target="_blank" rel="noreferrer noopener">Get the Adena wallet</a>)}
    </p>
  );
}

/** A textarea that reads `rescue ... --json` output. Calls onValue with the parsed call when it reads. */
export function PasteBox({ id, label, hint, expectFn, onValue }: {
  id: string; label: string; hint: ReactNode; expectFn: string; onValue: (p: Pasted) => void;
}) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);
  const read = (t: string) => {
    setText(t);
    if (!t.trim()) { setMsg(null); return; }
    const r = parsePasted(t);
    if (!r.ok) { setMsg({ bad: true, text: r.error }); return; }
    if (r.value.fn && r.value.fn !== expectFn) { setMsg({ bad: true, text: `This is the output for ${r.value.fn}, not ${expectFn}.` }); return; }
    setMsg({ bad: false, text: `Read ${r.value.args.length} argument${r.value.args.length === 1 ? '' : 's'} for ${expectFn}. Check them below.` });
    onValue(r.value);
  };
  return (
    <div className="cm-field">
      <label className="cm-label" htmlFor={id}>{label}</label>
      <textarea id={id} className="cm-input cm-paste" rows={4} value={text} spellCheck={false} onChange={(e) => read(e.target.value)} aria-describedby={`${id}-h`} />
      <p id={`${id}-h`} className={`cm-hint ${msg?.bad ? 'cm-hint--bad' : ''}`} role={msg ? 'status' : undefined}>{msg ? msg.text : hint}</p>
    </div>
  );
}

export interface FieldDef<K extends string> { k: K; label: string; hint: string; ok: (v: string) => boolean; numeric?: boolean }

export const hexField = <K extends string>(k: K, label: string, bytes: number): FieldDef<K> =>
  ({ k, label, hint: `${bytes * 2} hex characters`, ok: (v) => isHex(v.replace(/^0x/i, ''), bytes) });
export const addrField = <K extends string>(k: K, label: string): FieldDef<K> =>
  ({ k, label, hint: 'A g1 address', ok: (v) => GNO_ADDR_RE.test(v) });
export const intField = <K extends string>(k: K, label: string): FieldDef<K> =>
  ({ k, label, hint: 'A whole number, usually 0', ok: (v) => /^\d+$/.test(v), numeric: true });

export function Fields<K extends string>({ prefix, defs, value, set }: {
  prefix: string; defs: FieldDef<K>[]; value: Record<K, string>; set: (v: Record<K, string>) => void;
}) {
  return (
    <div className="cm-grid cm-grid--2" style={{ gap: '16px 20px' }}>
      {defs.map((x) => {
        const v = value[x.k]; const bad = v !== '' && !x.ok(v);
        return (
          <div className="cm-field" key={x.k} style={{ marginTop: 0 }}>
            <label className="cm-label" htmlFor={`${prefix}-${x.k}`}>{x.label}</label>
            <input id={`${prefix}-${x.k}`} className="cm-input" value={v} spellCheck={false} inputMode={x.numeric ? 'numeric' : undefined} aria-invalid={bad} aria-describedby={`${prefix}-${x.k}-h`} onChange={(e) => set({ ...value, [x.k]: e.target.value.trim() })} />
            <p id={`${prefix}-${x.k}-h`} className={`cm-hint ${bad ? 'cm-hint--bad' : ''}`}>{x.hint}</p>
          </div>
        );
      })}
    </div>
  );
}

/** The fields behind a paste: folded away while empty or fully read, open while something needs fixing. */
export function FoldFields<K extends string>({ prefix, defs, value, set }: {
  prefix: string; defs: FieldDef<K>[]; value: Record<K, string>; set: (v: Record<K, string>) => void;
}) {
  const filled = defs.filter((d) => value[d.k] !== '').length;
  const ok = allOk(defs, value);
  const empty = filled === 0 || defs.every((d) => value[d.k] === '' || (d.numeric && value[d.k] === '0'));
  const needsFix = !empty && !ok;
  const label = ok && !empty ? `All ${defs.length} values read and checked. Show them` : empty ? 'Type the values by hand instead' : 'Some values are missing or wrong';
  return (
    <details className="cm-raw cm-card cm-card__pad" open={needsFix || undefined}>
      <summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>{label}</summary>
      <div style={{ marginTop: 14 }}><Fields prefix={prefix} defs={defs} value={value} set={set} /></div>
    </details>
  );
}

export const allOk = <K extends string>(defs: FieldDef<K>[], v: Record<K, string>) => defs.every((d) => d.ok(v[d.k]));

/** Live view of one commit in coalqrc: when it was seen and from which block it may be revealed. */
export function CommitState({ h }: { h: string }) {
  const { net } = useNet();
  const ok = isHex(h, 32);
  const c = useCommitInfo(net, ok ? h : null);
  const st = useChainStatus(net);
  if (!ok) return null;
  const d = c.data?.state === 'ok' ? c.data.data : undefined;
  if (c.isLoading) return <p className="cm-muted" style={{ margin: 0 }}>Reading coalqrc…</p>;
  if (!d) return null;
  if (!d.found) return <div className="cm-sunk">coalqrc has no commit <span className="cm-mono">{shorten(h, 10, 6)}</span> yet <Tag kind="LIVE" />.</div>;
  const left = d.revealFrom !== undefined && st.data ? d.revealFrom - st.data.height : undefined;
  return (
    <div className="cm-sunk">
      Commit seen at block <b className="cm-num">{d.height?.toLocaleString('en-US')}</b>{d.committer ? <> from <span className="cm-mono">{shorten(d.committer, 8, 5)}</span></> : null}.{' '}
      {left !== undefined && left > 0 ? <>The seal can be sent in <b className="cm-num">{left}</b> block{left === 1 ? '' : 's'} (block {d.revealFrom?.toLocaleString('en-US')}).</> : <>The seal can be sent now.</>} <Tag kind="LIVE" />
    </div>
  );
}

/** Live IsSealed / SealInfo for one address, read from coalqrc's own render. */
export function SealState({ address, compact }: { address: string; compact?: boolean }) {
  const { net } = useNet();
  const s = useQrcSeal(net, GNO_ADDR_RE.test(address) ? address : null);
  const st = useChainStatus(net);
  if (!GNO_ADDR_RE.test(address)) return null;
  if (s.isLoading) return <p className="cm-muted" style={{ margin: 0 }}>Reading coalqrc…</p>;
  if (s.data?.state === 'not-deployed') return <Notice>coalqrc is not on this network yet, so no account can be sealed here.</Notice>;
  const v = s.data?.state === 'ok' ? s.data.data : undefined;
  if (!v) return null;
  if (!v.bound) {
    return <div className="cm-sunk"><b>Not sealed.</b> coalqrc has no seal for <span className="cm-mono">{shorten(address, 8, 5)}</span>. Its curve key alone can still move coins out of the vaults after the delay. <Tag kind="LIVE" /></div>;
  }
  const left = !v.final && v.finalHeight !== undefined && st.data ? v.finalHeight - st.data.height : undefined;
  return (
    <div className="cm-seal-state">
      <p style={{ margin: 0 }}>
        <b>{v.final ? 'Sealed, final.' : 'Sealed, provisional.'}</b>{' '}
        {v.final
          ? `Nothing can change this seal any more (IsSealed is true since block ${v.finalHeight?.toLocaleString('en-US')}).`
          : `An earlier commit or an Escalate can still replace it until block ${v.finalHeight?.toLocaleString('en-US')}${left !== undefined && left > 0 ? `, ${left} block${left === 1 ? '' : 's'} from now` : ''}. Vaults already refuse curve-key requests.`}{' '}
        <Tag kind="LIVE" />
      </p>
      {!compact && (
        <dl className="cm-kv" style={{ marginTop: 12 }}>
          <dt>Proof</dt><dd>{v.kind === 'ancestor' ? 'ancestor (Escalate)' : v.kind ?? '?'}</dd>
          <dt>SHA-256 root</dt><dd className="cm-mono">{v.rootSha ? shorten(v.rootSha, 12, 8) : '?'}</dd>
          <dt>Keccak-256 root</dt><dd className="cm-mono">{v.rootKec ? shorten(v.rootKec, 12, 8) : '?'}</dd>
          <dt>Commit / bind block</dt><dd className="cm-num">{v.commitHeight?.toLocaleString('en-US') ?? '?'} / {v.bindHeight?.toLocaleString('en-US') ?? '?'}</dd>
          {v.sentBy && <><dt>Sent by</dt><dd className="cm-mono">{shorten(v.sentBy, 8, 5)}</dd></>}
          {v.leavesUsed !== undefined && <><dt>Lamport leaves used</dt><dd className="cm-num">{v.leavesUsed} of 64</dd></>}
        </dl>
      )}
      {!compact && <p className="cm-muted" style={{ margin: '8px 0 0', fontSize: 14 }}><a href={realmUrl(net, 'qrc', `account/${address}`)} target="_blank" rel="noreferrer noopener">Open this account in coalqrc on gnoweb</a></p>}
    </div>
  );
}
