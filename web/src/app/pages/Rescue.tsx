import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { InstanceSwitch, PageHead, SubTabs, useInst, useInstSearch } from '../common';
import { Code, Notice } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useOverview } from '../../chain/queries';
import * as calls from '../../chain/calls';
import { GNO_ADDR_RE } from '../../lib/format';
import { isHex } from '../../lib/hex';
import { commitHash } from '../../lib/commit';
import { NETWORKS, realmPath } from '../../chain/networks';

const TABS = [
  { id: 'commit', label: '1. Commit' },
  { id: 'claim', label: '2. Claim' },
  { id: 'spend', label: '3. Spend with Lamport' },
];

type Fields = calls.ClaimInput;
const EMPTY: Fields = { addr: '', pub33: '', chain32: '', index: '0', root32: '', salt32: '' };

const FIELDS: { k: keyof Fields; label: string; hint: string; ok: (v: string) => boolean }[] = [
  { k: 'addr', label: 'Account address', hint: 'The account you are rescuing, g1...', ok: (v) => GNO_ADDR_RE.test(v) },
  { k: 'pub33', label: 'Account public key (pub33)', hint: '66 hex characters', ok: (v) => isHex(v, 33) },
  { k: 'chain32', label: 'Chain code (chain32)', hint: '64 hex characters', ok: (v) => isHex(v, 32) },
  { k: 'index', label: 'Address index', hint: 'A whole number, usually 0', ok: (v) => /^\d+$/.test(v) },
  { k: 'root32', label: 'Lamport root (root32)', hint: '64 hex characters', ok: (v) => isHex(v, 32) },
  { k: 'salt32', label: 'Salt (salt32)', hint: '64 hex characters', ok: (v) => isHex(v, 32) },
];
const allOk = (f: Fields) => FIELDS.every((x) => x.ok(f[x.k]));

function useGate() {
  const w = useWallet();
  const { net } = useNet();
  const [inst] = useInst();
  const ov = useOverview(net, inst);
  const deployed = ov.data ? ov.data.state === 'ok' : undefined;
  const why = deployed === false ? `${realmPath(inst)} is not on this network yet.` : !w.session ? 'Signing needs Adena.' : null;
  return { ok: !why, why, w };
}

function GateLine({ why }: { why: string | null }) {
  const w = useWallet();
  if (!why) return null;
  return (
    <p className="cm-act__blocked">{why}{' '}
      {!w.session && (w.installed
        ? <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
        : <a href="https://adena.app" target="_blank" rel="noreferrer noopener">Get the Adena wallet</a>)}
    </p>
  );
}

function Commit({ f }: { f: Fields }) {
  const [inst] = useInst();
  const s = useInstSearch();
  const tx = useTx('Committed');
  const g = useGate();
  const [h, setH] = useState('');
  const bad = h !== '' && !isHex(h, 32);
  const ready = allOk(f);
  return (
    <section className="cm-card" aria-labelledby="c-h">
      <div className="cm-card__h"><h2 id="c-h">Commit to a claim</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Commit(hHex)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>A commit fixes your place in line without revealing anything. The claim that follows has to point at a commit at least 5 blocks old, so nobody can copy your claim and jump ahead of it.</p>
        <div className="cm-field">
          <label className="cm-label" htmlFor="c-hash">Commit hash</label>
          <input id="c-hash" className="cm-input" value={h} spellCheck={false} onChange={(e) => setH(e.target.value.trim())} aria-invalid={bad} aria-describedby="c-hash-h" />
          <p id="c-hash-h" className={`cm-hint ${bad ? 'cm-hint--bad' : ''}`}>{bad ? 'The hash is 64 hex characters.' : 'Paste the hash the rescue tool printed, or compute it from the claim values.'}</p>
        </div>
        <div className="cm-act__go">
          <button type="button" className="cm-btn" disabled={!ready} onClick={() => { try { setH(commitHash(f.addr, f.root32, f.salt32, f.pub33, f.chain32)); } catch { /* lengths checked */ } }}>Compute from the claim values</button>
          {!ready && <span className="cm-act__blocked">Fill the values on <Link to={`/app/rescue/claim${s}`}>the Claim step</Link> first.</span>}
        </div>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !isHex(h, 32) || tx.busy} onClick={() => tx.review(calls.commit(inst, h))}>Review the commit<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <GateLine why={g.why} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

function Claim({ f, set }: { f: Fields; set: (f: Fields) => void }) {
  const [inst] = useInst();
  const tx = useTx('Claimed');
  const g = useGate();
  return (
    <section className="cm-card" aria-labelledby="cl-h">
      <div className="cm-card__h"><h2 id="cl-h">Claim with the xpub reveal</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>Claim(...)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>The realm derives the account from these values on chain. When it matches, the account binds to your Lamport root and every request the thief made is voided. All six values come from the offline rescue tool.</p>
        <div className="cm-grid cm-grid--2" style={{ gap: '16px 20px' }}>
          {FIELDS.map((x) => {
            const v = f[x.k]; const bad = v !== '' && !x.ok(v);
            return (
              <div className="cm-field" key={x.k} style={{ marginTop: 0 }}>
                <label className="cm-label" htmlFor={`cl-${x.k}`}>{x.label}</label>
                <input id={`cl-${x.k}`} className="cm-input" value={v} spellCheck={false} inputMode={x.k === 'index' ? 'numeric' : undefined} aria-invalid={bad} aria-describedby={`cl-${x.k}-h`} onChange={(e) => set({ ...f, [x.k]: e.target.value.trim() })} />
                <p id={`cl-${x.k}-h`} className={`cm-hint ${bad ? 'cm-hint--bad' : ''}`}>{x.hint}</p>
              </div>
            );
          })}
        </div>
        <Notice>The claim publishes the account-level xpub. That is public data, and the realm needs about 0.53 billion gas to derive from it, so the fee is higher than a normal call.</Notice>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !allOk(f) || tx.busy} onClick={() => tx.review(calls.claim(inst, f))}>Review the claim<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <GateLine why={g.why} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

function Spend() {
  const { net } = useNet();
  const [inst] = useInst();
  const n = NETWORKS[net];
  const make = `echo "<mnemonic>" | rescue spend --account 0 --index 0 --to <g1 address> --amount <ugnot> --leaf <leaf> --out tx.json --realm ${realmPath(inst).split('/').pop()} --chain-id ${n.chainId}`;
  const sign = `gnokey query auth/accounts/<caller>\ngnokey sign -tx-path tx.json -chainid ${n.chainId} -account-number <N> -account-sequence <S> -remote ${n.rpc} <key-name>\ngnokey broadcast -remote ${n.rpc} tx.json`;
  return (
    <section className="cm-card" aria-labelledby="sp-h">
      <div className="cm-card__h"><h2 id="sp-h">Move the coins with a Lamport signature</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>SpendLamport</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>Once the account is bound, only a one-time Lamport signature from your root can move its coins. The signed call is about 34 KB, larger than a wallet popup holds, so the rescue tool builds it on your machine and gnokey sends it.</p>
        <ol className="cm-steps-list">
          <li>Build and sign the spend offline. Each leaf works once and is spent when signed.</li>
        </ol>
        <Code text={make} />
        <ol className="cm-steps-list" start={2}>
          <li>Sign the transaction file with the account that pays the fee, then broadcast it.</li>
        </ol>
        <Code text={sign} />
        <p className="cm-muted" style={{ margin: 0 }}>The tool checks its own signature with an independent verifier before it writes the file. The rescue tool lives in tools/rescue in the repository.</p>
      </div>
    </section>
  );
}

export default function Rescue() {
  const { tab = 'commit' } = useParams();
  const s = useInstSearch();
  // Kept in memory only: the salt stays secret until the claim is sent.
  const [f, set] = useState<Fields>(EMPTY);
  if (!TABS.some((t) => t.id === tab)) return <Navigate to={`/app/rescue/commit${s}`} replace />;
  return (
    <>
      <PageHead title="Rescue" sub="Take an account back from a thief in three steps: commit, claim, then spend with a key only you hold." aside={<InstanceSwitch />} />
      <SubTabs base="/app/rescue" tabs={TABS} current={tab} />
      {tab === 'commit' && <Commit f={f} />}
      {tab === 'claim' && <Claim f={f} set={set} />}
      {tab === 'spend' && <Spend />}
    </>
  );
}
