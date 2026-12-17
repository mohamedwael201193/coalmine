/**
 * Withdraw from a vault that checks coalseal (coalvault or coaltips) with the 24 recovery words:
 * type the words, one signature is made in this browser, then it is sent from Adena or from a one-off key.
 * The words are used in this tab only. A one-time key number is never offered twice for different payloads.
 */
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Notice } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useWallet } from './wallet';
import { useTx } from './useTx';
import { HelperSend } from './helperSend';
import { RecoveryInput } from './recoveryKit';
import { GateLine } from './sealkit';
import * as calls from '../chain/calls';
import { NETWORKS } from '../chain/networks';
import type { SealState } from '../engine/chain';
import { usedFromMask } from '../engine/chain';
import { ROTATE_LEAF } from '../engine/adapter';
import type { Lamport } from '../engine/lamport';
import { payloadFingerprint, spendCall } from '../engine/seal';
import type { Consumer } from '../engine/adapter';
import { pickLeaf } from '../lib/leafLedger';
import { signGuard, tabStore } from '../lib/signLedger';
import { rootUsedOnChain } from '../chain/queries';
import { GNO_ADDR_RE, gnotToUgnot, shorten, ugnotToGnot } from '../lib/format';

/** Chooses the next key for this exact payload and records it before anything is shown. */
export function chooseLeaf(net: string, addr: string, s: SealState, fingerprint: string): number {
  const scope = `${net}:${addr}:${s.rootSha.slice(0, 16)}:${s.epoch}`;
  return pickLeaf(localStorage, scope, [...usedFromMask(s.leafMask), ROTATE_LEAF], fingerprint).leaf;
}

export function WithdrawPanel({ consumer, addr, seal, balanceUgnot }: { consumer: Consumer; addr: string; seal: SealState; balanceUgnot: bigint }) {
  const { net } = useNet();
  const w = useWallet();
  const qc = useQueryClient();
  const [lam, setLam] = useState<Lamport | null>(null);
  const [to, setTo] = useState(w.session?.address ?? '');
  const [amt, setAmt] = useState('');
  const [signed, setSigned] = useState<{ spec: calls.CallSpec; leaf: number } | null>(null);
  const [method, setMethod] = useState<'adena' | 'key'>('adena');
  const [err, setErr] = useState<string | null>(null);
  const [landed, setLanded] = useState(false);
  const tx = useTx('Withdrawn');

  const ug = gnotToUgnot(amt);
  const amtOk = ug !== null && ug > 0n && ug <= balanceUgnot;
  const toOk = GNO_ADDR_RE.test(to);
  const rootsOk = !lam || (lam.rootShaHex === seal.rootSha && lam.rootKecHex === seal.rootKec);
  const left = useMemo(() => 63 - usedFromMask(seal.leafMask).filter((i) => i < 63).length, [seal.leafMask]);

  // before the one-time signature the words must belong to a seal on the chain (RootUsed true for both roots)
  const sign = async () => {
    if (!lam || !ug || !rootsOk) return;
    setErr(null);
    try {
      if (!(await rootUsedOnChain(net, lam.rootShaHex)) || !(await rootUsedOnChain(net, lam.rootKecHex))) {
        throw new Error('These words do not belong to any seal on the chain. Check the words.');
      }
      const payload = `${consumer === 'coalvault' ? 'spend' : 'withdraw'}:${to}:${ug}`;
      const leaf = chooseLeaf(net, addr, seal, payloadFingerprint({ chainId: NETWORKS[net].chainId, consumer, payload, epoch: seal.epoch }));
      const guard = signGuard(tabStore(), lam.fingerprint, addr, seal.epoch, consumer === 'coalvault' ? 'spend' : 'withdraw');
      const c = spendCall(lam, { chainId: NETWORKS[net].chainId, consumer, addr, to, amount: ug, leaf, epoch: seal.epoch, guard });
      const base = calls.spend(addr, to, ug, ugnotToGnot(ug), leaf, c.args);
      setSigned({ leaf, spec: consumer === 'coalvault' ? base : { ...base, realm: 'tips', func: 'Withdraw', title: 'Withdraw from the tip jar', gasWanted: calls.GAS.withdraw, review: base.review.map((r) => (r.k === 'Realm' ? { ...r, v: r.v.replace('coalvault', 'coaltips') } : r)) } });
    } catch (e) { setErr((e as Error).message); }
  };

  if (seal.nextLeaf < 0 || left <= 0) return <Notice tone="err">All spend keys of this seal are used. Renew your keys first (Renew keys page); the 64th key is reserved for that.</Notice>;
  return (
    <div className="cm-act">
      <p style={{ margin: 0 }}>Balance you can withdraw: <b>{ugnotToGnot(balanceUgnot)} GNOT</b>. {left} spend key{left === 1 ? '' : 's'} left.</p>
      {!lam
        ? <RecoveryInput address={addr} epoch={seal.epoch} onReady={(l) => { setLam(l); setErr(null); }} hint="Type the 24 words you saved when you sealed. They stay in this tab." />
        : !rootsOk
          ? <Notice tone="err">These words are not the ones this account is sealed with (the roots differ). <button type="button" className="cm-linkbtn" onClick={() => setLam(null)}>Type other words</button></Notice>
          : <p style={{ margin: 0 }}>The words match your seal. <button type="button" className="cm-linkbtn" onClick={() => { setLam(null); setSigned(null); }}>Use other words</button></p>}
      {lam && rootsOk && (
        <>
          <div className="cm-field" style={{ marginTop: 0 }}>
            <label className="cm-label" htmlFor="wd-to">Pay to</label>
            <input id="wd-to" className="cm-input" value={to} spellCheck={false} onChange={(e) => { setTo(e.target.value.trim()); setSigned(null); }} aria-invalid={to !== '' && !toOk} />
            <p className={`cm-hint ${to !== '' && !toOk ? 'cm-hint--bad' : ''}`}>A g1 address.</p>
          </div>
          <div className="cm-field" style={{ marginTop: 0, maxWidth: 320 }}>
            <label className="cm-label" htmlFor="wd-amt">Amount (GNOT)</label>
            <input id="wd-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value.trim()); setSigned(null); }} aria-invalid={amt !== '' && !amtOk} />
            <p className={`cm-hint ${amt !== '' && !amtOk ? 'cm-hint--bad' : ''}`}>{amt !== '' && !amtOk ? 'A positive amount, at most your balance.' : 'Up to 6 decimals.'}</p>
          </div>
          {err && <p className="cm-hint cm-hint--bad" role="alert">{err}</p>}
          {!signed
            ? <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!toOk || !amtOk} onClick={() => void sign()}>Sign in this browser</button></div>
            : (
              <>
                <Notice tone="ok">Signed with one-time key number {signed.leaf} of the 63 spend keys. Nothing has been sent yet. Choose how to send it.</Notice>
                <div className="cm-seg" role="group" aria-label="How to send">
                  <button type="button" aria-pressed={method === 'adena'} onClick={() => setMethod('adena')}>Send from Adena</button>
                  <button type="button" aria-pressed={method === 'key'} onClick={() => setMethod('key')}>Pay the fee with a one-off key</button>
                </div>
                {method === 'adena'
                  ? <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!w.session || tx.busy} onClick={() => tx.review(signed.spec)}>Review and send</button><GateLine why={w.session ? null : 'Signing needs the Adena wallet.'} /><span className="cm-muted">The signature is 44 KB. If Adena refuses a call this large, use the one-off key.</span></div>
                  : <HelperSend spec={signed.spec} onSent={() => { setLanded(true); void qc.invalidateQueries(); }} />}
                {tx.node}
                {landed && <Notice tone="ok" role="status">Sent. {ugnotToGnot(ug ?? 0n)} GNOT left the vault for {shorten(to, 8, 5)}.</Notice>}
              </>
            )}
        </>
      )}
    </div>
  );
}
