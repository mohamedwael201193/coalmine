import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHead } from '../common';
import { CommitState, GateLine, SealState, useSealView, useSendGate } from '../sealkit';
import { EscalateTextBox, OfflineGuide, SealTextBox } from '../offlineGuide';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { Notice } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import * as calls from '../../chain/calls';
import { blocksToWords } from '../../chain/networks';
import { useCommit, useWindows } from '../../chain/queries';
import type { EscalateBundle, SealExtra } from '../../engine/protocol';
import type { SealBundle } from '../../engine/seal';
import { GNO_ADDR_RE, shorten } from '../../lib/format';
import { ReminderButton, WatchPanel } from '../watchkit';

type Mode = 'xpub' | 'escalate';

export default function Rescue() {
  const w = useWallet();
  const { net } = useNet();
  const win = useWindows(net);
  const [sp] = useSearchParams();
  const fromLink = sp.get('address') ?? '';
  const [typed, setTyped] = useState(GNO_ADDR_RE.test(fromLink) ? fromLink : '');
  const addr = GNO_ADDR_RE.test(typed) ? typed : w.session?.address;
  const v = useSealView(addr, true);
  const s = v.s;
  const [mode, setMode] = useState<Mode>('xpub');
  const [sealB, setSealB] = useState<{ bundle: SealBundle; extra: SealExtra } | null>(null);
  const [escB, setEscB] = useState<EscalateBundle | null>(null);
  const h = mode === 'xpub' ? sealB?.bundle.h : escB?.h;
  const bAddr = mode === 'xpub' ? sealB?.bundle.address : escB?.address;
  const commit = useCommit(net, h ?? null);
  const ci = commit.data?.state === 'ok' && commit.data.data.found ? commit.data.data : undefined;
  const gate = useSendGate('seal', v.notDeployed ? false : undefined);
  const tx = useTx('Done');
  const secs = v.spb.seconds;
  const sameAcct = !!addr && bAddr === addr;
  const canReveal = !!ci && !!w.session && sameAcct && (mode === 'escalate' || w.session.address === addr);

  return (
    <>
      <PageHead title="Rescue my account" sub="Someone sealed your account? If a thief with your key sealed it first, a stronger proof replaces that seal, as long as the seal is not final yet. Only a stronger proof replaces a seal; the first seal of each kind stands." />
      <section className="cm-card cm-gap"><div className="cm-card__h"><h2>1. Check the account</h2></div><div className="cm-card__pad cm-act">
        <div className="cm-field" style={{ marginTop: 0 }}>
          <label className="cm-label" htmlFor="rc-addr">Account address</label>
          <input id="rc-addr" className="cm-input" value={typed} placeholder={w.session?.address ?? 'g1...'} spellCheck={false} onChange={(e) => setTyped(e.target.value.trim())} />
          <p className="cm-hint">Leave it empty to use your connected wallet.</p>
        </div>
        {addr && <SealState address={addr} />}
        {s && !s.bound && <Notice>This account has no seal, so there is nothing to take back. <Link to="/app/seal">Seal it yourself</Link>.</Notice>}
        {s?.bound && s.final && <Notice tone="err">This seal is final. Nothing can replace it any more, not even your seed. If you made it, it is yours; if not, the coins sealed here can only be moved by the words that made it.</Notice>}
        {s?.bound && !s.final && <Notice>You have {v.left?.toLocaleString('en-US')} blocks ({v.left !== undefined ? blocksToWords(v.left, secs) : '?'}) left. Anything you send must land before block {s.finalHeight.toLocaleString('en-US')}. A seed proof takes about {win.N} blocks of waiting plus its own window, so start now.</Notice>}
        {s?.bound && !s.final && addr && v.left !== undefined && <div className="cm-act__go"><ReminderButton address={addr} blocksLeft={v.left} secondsPerBlock={secs} finalHeight={s.finalHeight} /></div>}
      </div></section>

      <WatchPanel initial={GNO_ADDR_RE.test(fromLink) ? fromLink : undefined} />

      {s?.bound && !s.final && (
        <>
          <div className="cm-seg" role="group" aria-label="Which proof">
            <button type="button" aria-pressed={mode === 'xpub'} onClick={() => setMode('xpub')}>Seed proof from the account (usual)</button>
            <button type="button" aria-pressed={mode === 'escalate'} onClick={() => setMode('escalate')}>Escalate (last resort)</button>
          </div>
          {mode === 'xpub'
            ? <OfflineGuide what="Prove your seed" tab="Take my account back" why="Your wallet seed phrase and 24 recovery words are typed only into the offline file. It gives you one text with public values: a commit hash, your account public key and your new roots." />
            : (
              <>
                <Notice tone="err"><b>Escalate publishes your seed&rsquo;s coin-type 118 key, m/44&rsquo;/118&rsquo;, for ever.</b> Use it only when the account itself cannot send (a bot drains its gas) or an xpub seal beat you. Strangers can then seal every other account of this seed, gno.land addresses included, and spend every Cosmos-family account of it. Move those coins out FIRST and treat the seed as burned.</Notice>
                <OfflineGuide what="Prepare the escalate text" tab="Last resort: Escalate" why="Escalate has its own commit (tier ancestor), which binds the ancestor key itself. The offline page prepares exactly that one; the xpub commit does not work for it." />
              </>
            )}
          <section className="cm-card cm-gap"><div className="cm-card__h"><h2>2. Paste, commit, wait, reveal</h2></div><div className="cm-card__pad cm-act">
            {mode === 'xpub' ? <SealTextBox onValue={setSealB} /> : <EscalateTextBox onValue={setEscB} />}
            {mode === 'xpub' && sealB && sealB.extra.siblings && sealB.extra.siblings.length > 1 && (
              <Notice><b>Other accounts of the same wallet.</b> A seed proof publishes the account public key of your wallet. A thief who holds one key of it can then work out the keys of {sealB.extra.siblings.slice(0, 5).map((a) => shorten(a, 6, 4)).join(', ')} and the rest of this wallet account. Move their coins out first.</Notice>
            )}
            {h && !sameAcct && <Notice tone="err">This text is for {shorten(bAddr ?? '', 10, 6)}, not for {addr ? shorten(addr, 10, 6) : 'the account above'}.</Notice>}
            {h && sameAcct && (
              <>
                <div className="cm-act__go">
                  <button type="button" className="cm-btn cm-btn--primary" disabled={!gate.ok || tx.busy || !!ci} onClick={() => tx.review(calls.commit(h, mode === 'xpub' ? 'xpub' : 'ancestor'))}>{ci ? 'Commit sent' : `Send the ${mode === 'xpub' ? 'xpub' : 'ancestor'} commit`}</button>
                  <GateLine why={gate.why} />
                </div>
                <CommitState h={h} />
              </>
            )}
            {h && sameAcct && ci && (
              <div className="cm-act__go">
                {mode === 'xpub' && sealB && (
                  <button type="button" className="cm-btn cm-btn--primary" disabled={!canReveal || tx.busy || (v.height !== undefined && ci.revealFrom !== undefined && v.height < ci.revealFrom)} onClick={() => tx.review(calls.sealWithXpub({ addr: sealB.bundle.address, pub33: sealB.bundle.pub33, chain32: sealB.bundle.chain32, index: String(sealB.bundle.index), rootSha: sealB.bundle.rootSha, rootKec: sealB.bundle.rootKec, salt32: sealB.bundle.salt32 }, win.D2, blocksToWords(win.D2, secs)))}>Take the account back</button>
                )}
                {mode === 'escalate' && escB && (
                  <button type="button" className="cm-btn cm-btn--danger" disabled={!canReveal || tx.busy || (v.height !== undefined && ci.revealFrom !== undefined && v.height < ci.revealFrom)} onClick={() => tx.review(calls.escalate({ addr: escB.address, k32: escB.kHex, c32: escB.cHex, account: String(escB.account), index: String(escB.index), rootSha: escB.rootSha, rootKec: escB.rootKec, salt32: escB.salt32 }))}>Escalate</button>
                )}
                {mode === 'xpub' && w.session && addr && w.session.address !== addr && <span className="cm-act__blocked">The seed proof must be sent by the account itself. Switch Adena to {shorten(addr, 8, 5)}, or use Escalate from any wallet.</span>}
              </div>
            )}
            {tx.node}
          </div></section>
        </>
      )}
    </>
  );
}
