import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { DataState, PageHead } from '../common';
import { GateLine, SealState, useSealView } from '../sealkit';
import { RecoveryInput } from '../recoveryKit';
import { HelperSend } from '../helperSend';
import { chooseLeaf } from '../withdraw';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import * as calls from '../../chain/calls';
import { NETWORKS } from '../../chain/networks';
import { rootUsedOnChain, useKeyBatches, type KeyBatch } from '../../chain/queries';
import { usedFromMask } from '../../engine/chain';
import type { Lamport } from '../../engine/lamport';
import { KEYS_REALM, MAX_BATCH, batchText, parseBatchText, parseKeyLines, registerPayload, revokePayload } from '../../engine/pubkeys';
import { payloadFingerprint, registerCall, revokeCall } from '../../engine/seal';
import { signGuard, tabStore } from '../../lib/signLedger';
import { shorten } from '../../lib/format';

const EXAMPLE = 'slh-dsa-sha2-128s 0x<64 hex digits>\nml-dsa-65 <base64 of the public key>';

interface Signed { spec: calls.CallSpec; leaf: number; what: string }

function Panel({ addr }: { addr: string }) {
  const { net } = useNet();
  const w = useWallet();
  const qc = useQueryClient();
  const v = useSealView(addr, true);
  const s = v.s;
  const q = useKeyBatches(net, addr);
  const [text, setText] = useState('');
  const [lam, setLam] = useState<Lamport | null>(null);
  const [signed, setSigned] = useState<Signed | null>(null);
  const [method, setMethod] = useState<'adena' | 'key'>('adena');
  const [err, setErr] = useState<string | null>(null);
  const [landed, setLanded] = useState(false);
  const tx = useTx('Registered');

  const parsed = useMemo(() => parseKeyLines(text), [text]);
  const entries = parsed.entries;
  const batches = q.data?.state === 'ok' ? q.data.data : undefined;
  const n = (batches?.count ?? 0) + 1;
  const rootsOk = !lam || !s || (lam.rootShaHex === s.rootSha && lam.rootKecHex === s.rootKec);
  const left = s ? 63 - usedFromMask(s.leafMask).filter((i) => i < 63).length : 0;
  const ready = !!s?.bound && s.final;
  const canSign = ready && !!lam && rootsOk && left > 0;

  const sign = async (kind: 'register' | 'revoke', batch?: KeyBatch) => {
    if (!lam || !s) return;
    setErr(null); setLanded(false);
    try {
      if (!(await rootUsedOnChain(net, lam.rootShaHex)) || !(await rootUsedOnChain(net, lam.rootKecHex))) {
        throw new Error('These words do not belong to any seal on the chain. Check the words.');
      }
      const chainId = NETWORKS[net].chainId;
      const entriesText = batchText(entries);
      const num = kind === 'register' ? n : batch!.n;
      const payload = kind === 'register' ? registerPayload(num, entriesText) : revokePayload(num);
      const leaf = chooseLeaf(net, addr, s, payloadFingerprint({ chainId, consumer: KEYS_REALM, payload, epoch: s.epoch }));
      const guard = signGuard(tabStore(), lam.fingerprint, addr, s.epoch, `keys-${kind}`);
      if (kind === 'register') {
        const c = registerCall(lam, { chainId, addr, epoch: s.epoch, leaf, n: num, entries: entriesText, guard });
        setSigned({ leaf, what: `${entries.length} key${entries.length === 1 ? '' : 's'} as batch ${num}`, spec: calls.registerKeys(addr, num, entries.length, leaf, c.args) });
      } else {
        const c = revokeCall(lam, { chainId, addr, epoch: s.epoch, leaf, n: num, guard });
        setSigned({ leaf, what: `batch ${num} revoked`, spec: calls.revokeKeys(addr, num, leaf, c.args) });
      }
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <SealState address={addr} compact />
      {s && !ready && <Notice>New keys can only be signed in by an account with a <b>final</b> seal. {s.bound ? `Yours becomes final at block ${s.finalHeight.toLocaleString('en-US')}.` : <>This account is not sealed. <Link to="/app/seal">Seal it first</Link>.</>}</Notice>}

      <section className="cm-card cm-gap" aria-labelledby="ky-in">
        <div className="cm-card__h"><h2 id="ky-in">1. Your new public keys</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>one per line</span></div>
        <div className="cm-card__pad cm-act">
          <div className="cm-field" style={{ marginTop: 0 }}>
            <label className="cm-label" htmlFor="ky-text">Public keys, one per line: algorithm, a space, then the key in hex or base64</label>
            <textarea id="ky-text" className="cm-input" rows={5} spellCheck={false} placeholder={EXAMPLE} value={text} onChange={(e) => { setText(e.target.value); setSigned(null); }} style={{ fontFamily: 'var(--cm-mono)', fontSize: 14 }} />
            <p className="cm-hint">Up to {MAX_BATCH} keys. Only the SHA-256 and Keccak-256 digests of each key go on chain. Never paste a private key.</p>
          </div>
          {parsed.errors.map((e) => <p key={`${e.line}${e.message}`} className="cm-hint cm-hint--bad" role="alert">{e.line ? `Line ${e.line}: ` : ''}{e.message}{e.text ? ` (${e.text})` : ''}</p>)}
          {entries.length > 0 && (
            <div className="cm-scroll-x"><table className="cm-table">
              <thead><tr><th>Algorithm</th><th>Bytes</th><th>SHA-256</th><th>Keccak-256</th></tr></thead>
              <tbody>{entries.map((e) => <tr key={e.text}><td>{e.algo}</td><td className="cm-num">{e.length.toLocaleString('en-US')}</td><td className="cm-mono">{shorten(e.sha, 10, 6)}</td><td className="cm-mono">{shorten(e.kec, 10, 6)}</td></tr>)}</tbody>
            </table></div>
          )}
        </div>
      </section>

      <section className="cm-card cm-gap" aria-labelledby="ky-sign">
        <div className="cm-card__h"><h2 id="ky-sign">2. Sign with your 24 words</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalkeys.Register()</span></div>
        <div className="cm-card__pad cm-act">
          {ready && left > 0 && <p style={{ margin: 0 }}>{left} spend key{left === 1 ? '' : 's'} left. One key signs the whole batch, up to {MAX_BATCH} new keys.</p>}
          {ready && left <= 0 && <Notice tone="err">All spend keys of this seal are used. <Link to="/app/renew">Renew your keys</Link> first.</Notice>}
          {ready && !lam && <RecoveryInput address={addr} epoch={s!.epoch} onReady={(l) => { setLam(l); setErr(null); }} hint="Type the 24 words you saved when you sealed. They stay in this tab." />}
          {lam && !rootsOk && <Notice tone="err">These words are not the ones this account is sealed with. <button type="button" className="cm-linkbtn" onClick={() => setLam(null)}>Type other words</button></Notice>}
          {lam && rootsOk && <p style={{ margin: 0 }}>The words match your seal. <button type="button" className="cm-linkbtn" onClick={() => { setLam(null); setSigned(null); }}>Use other words</button></p>}
          {err && <p className="cm-hint cm-hint--bad" role="alert">{err}</p>}
          {!signed && (
            <div className="cm-act__go">
              <button type="button" className="cm-btn cm-btn--primary" disabled={!canSign || entries.length === 0 || parsed.errors.length > 0 || !batches} onClick={() => void sign('register')}>Sign this batch in this browser<ArrowRight size={18} aria-hidden className="cm-go" /></button>
              <GateLine why={!ready ? 'Needs a final seal.' : !lam ? 'Type your 24 words first.' : entries.length === 0 ? 'Add at least one key.' : null} />
            </div>
          )}
          {signed && (
            <>
              <Notice tone="ok">Signed {signed.what} with one-time key number {signed.leaf} of the 63 spend keys. Nothing has been sent yet. Choose how to send it.</Notice>
              <div className="cm-seg" role="group" aria-label="How to send">
                <button type="button" aria-pressed={method === 'adena'} onClick={() => setMethod('adena')}>Send from Adena</button>
                <button type="button" aria-pressed={method === 'key'} onClick={() => setMethod('key')}>Pay the fee with a one-off key</button>
              </div>
              {method === 'adena'
                ? <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!w.session || tx.busy} onClick={() => tx.review(signed.spec)}>Review and send</button><GateLine why={w.session ? null : 'Signing needs the Adena wallet.'} /><span className="cm-muted">If Adena refuses a call this large, use the one-off key.</span></div>
                : <HelperSend spec={signed.spec} onSent={() => { setLanded(true); void qc.invalidateQueries(); }} />}
              {tx.node}
              {landed && <Notice tone="ok" role="status">Sent. The list below updates by itself.</Notice>}
            </>
          )}
        </div>
      </section>

      <section className="cm-card cm-gap" aria-labelledby="ky-list">
        <div className="cm-card__h"><h2 id="ky-list">Registered batches</h2><Tag kind="LIVE" /></div>
        <div className="cm-card__pad cm-act">
          {batches && batches.count === 0 && <p style={{ margin: 0 }}>Nothing is registered for this account yet.</p>}
          {batches && batches.batches.map((b) => {
            const es = parseBatchText(b.entries);
            return (
              <details key={b.n} className="cm-sunk">
                <summary><b>Batch {b.n}</b>: {es.length} key{es.length === 1 ? '' : 's'}, block {b.height.toLocaleString('en-US')}{' '}
                  {b.revoked ? <Tag kind="PENDING">Revoked</Tag> : <Tag kind="LIVE">Live</Tag>}</summary>
                <div className="cm-scroll-x"><table className="cm-table">
                  <thead><tr><th>Algorithm</th><th>Bytes</th><th>SHA-256</th><th>Keccak-256</th></tr></thead>
                  <tbody>{es.map((e) => <tr key={e.sha + e.kec}><td>{e.algo}</td><td className="cm-num">{e.length.toLocaleString('en-US')}</td><td className="cm-mono">{shorten(e.sha, 10, 6)}</td><td className="cm-mono">{shorten(e.kec, 10, 6)}</td></tr>)}</tbody>
                </table></div>
                {!b.revoked && <div className="cm-act__go" style={{ marginTop: 10 }}><button type="button" className="cm-btn cm-btn--sm" disabled={!canSign} title={canSign ? '' : 'Needs a final seal and your 24 words above'} onClick={() => void sign('revoke', b)}>Revoke batch {b.n}</button></div>}
              </details>
            );
          })}
          {batches && batches.count > batches.batches.length && <p className="cm-muted" style={{ margin: 0 }}>Showing the newest {batches.batches.length} of {batches.count}.</p>}
        </div>
      </section>
    </>
  );
}

export default function Keys() {
  const { net } = useNet();
  const w = useWallet();
  const addr = w.session?.address;
  const q = useKeyBatches(net, addr);
  return (
    <>
      <PageHead title="New keys" sub="Use your seal to sign in new public keys, for example quantum-proof ones, so a chain or realm can recognise them later. Paste the keys, sign once with your 24 words, and up to 128 keys are registered with that one signature." />
      {!addr
        ? <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">Connect Adena to register keys.</h3><GateLine why="Signing needs the Adena wallet." /></div>
        : q.data?.state === 'not-deployed' || q.isLoading || (q.isError && !q.data)
          ? <DataState q={q} realm="keys" rows={2}>{() => null}</DataState>
          : <Panel addr={addr} />}
    </>
  );
}
