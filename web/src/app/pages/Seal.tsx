import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PageHead } from '../common';
import { useTx, type Verify } from '../useTx';
import { useWallet } from '../wallet';
import { GateLine, SealState, useSealView, useSendGate } from '../sealkit';
import { BuildBar, RecoveryMaker } from '../recoveryKit';
import { OfflineGuide, RootsTextBox } from '../offlineGuide';
import { Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import * as calls from '../../chain/calls';
import { NETWORKS, blocksToWords } from '../../chain/networks';
import { useWindows } from '../../chain/queries';
import { qeval } from '../../chain/rpc';
import { realmPath } from '../../chain/networks';
import { evalValues } from '../../engine/chain';
import type { Lamport } from '../../engine/lamport';
import type { Roots } from '../../engine/protocol';
import { shorten } from '../../lib/format';
import { ReminderButton } from '../watchkit';

type Source = 'here' | 'offline';

export default function Seal() {
  const w = useWallet();
  const { net } = useNet();
  const win = useWindows(net);
  const address = w.session?.address;
  const v = useSealView(address, true);
  const [source, setSource] = useState<Source>('here');
  const [roots, setRoots] = useState<Roots | null>(null);
  const [lam, setLam] = useState<Lamport | null>(null);

  const sealed = !!v.s?.bound;
  const mine = !!roots && !!v.s && v.s.rootSha === roots.rootSha && v.s.rootKec === roots.rootKec;
  const gate = useSendGate('seal', v.notDeployed ? false : undefined);
  const otherAccount = !!roots?.address && !!address && roots.address !== address;
  const why = gate.why ?? (sealed ? 'This account already has a seal.' : !roots ? 'Make your recovery words first.' : otherAccount ? 'These roots were made for another account. Make the words for this one.' : null);

  // Once the seal is on the chain the key set is not needed any more: drop it from memory.
  useEffect(() => { if (sealed && lam) setLam(null); }, [sealed, lam]);
  // A different wallet account is a different seal: start the words again.
  useEffect(() => { setRoots(null); setLam(null); }, [address]);

  const verify: Verify = useCallback(async (spec) => {
    if (!address || spec.func !== 'SealWithKey') return undefined;
    const t = await qeval(net, realmPath('seal'), `SealInfo("${address}")`);
    const i = evalValues(t);
    if (i[0] !== 'key') return undefined;
    return { word: 'Sealed', sub: `Final at block ${Number(i[2]).toLocaleString('en-US')}` };
  }, [net, address]);
  const tx = useTx('Sealed', verify);

  const onMade = (l: Lamport) => { setLam(l); setRoots({ rootSha: l.rootShaHex, rootKec: l.rootKecHex }); };
  const secs = v.spb.seconds;

  return (
    <>
      <PageHead
        title="Seal your account"
        sub="Seal your account with one transaction, then put coins in the Coalmine vault. From then on your wallet key alone cannot take them out, not for a thief and not for a quantum computer. If a thief seals first, your seed phrase takes the account back."
        aside={<Link className="cm-btn cm-btn--sm" to="/practice">Practice first, no wallet</Link>}
      />

      <section className="cm-card cm-gap" aria-labelledby="sl-what">
        <div className="cm-card__h"><h2 id="sl-what">What a seal does</h2></div>
        <div className="cm-card__pad cm-act">
          <ul className="cm-steps-list">
            <li><b>A seal is a second lock on your vault coins.</b> After it, your wallet key alone cannot move them out; only your 24 new recovery words can.</li>
            <li><b>It protects coins in vaults that check coalseal</b>, such as the Coalmine vault. It does not protect coins left in your wallet.</li>
            <li>It becomes <b>final after {win.K.toLocaleString('en-US')} blocks</b> ({blocksToWords(win.K, secs)}). Until then, if a thief sealed your account first, your wallet seed phrase can still take it back. After that nothing can change it.</li>
            <li>It is <b>not audited</b>. Try it with the practice run first.</li>
            <li><b>Order:</b> seal first, then put coins in the vault. The vault page on gno.land lists the deposit first; either order works, but sealing first means a deposit never sits unprotected.</li>
          </ul>
          <details className="cm-more">
            <summary>Safety note: never share your xpub</summary>
            <p>Some wallets offer an extended public key (xpub) as a watch-only export. Never export or share it. With your account key and your xpub, a thief could make the same seed proof you can.</p>
          </details>
        </div>
      </section>

      {w.session && <section className="cm-card cm-gap" aria-label="This account"><div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>Account <span className="cm-mono cm-break">{w.session.address}</span> on {NETWORKS[net].label}.</p>
        <SealState address={w.session.address}>
          {sealed && (
            <div className="cm-act__go" style={{ marginTop: 14 }}>
              {mine && v.s?.final && <Link className="cm-btn cm-btn--primary cm-btn--sm" to="/app/vault/deposit">Put coins in the vault<ArrowRight size={18} aria-hidden className="cm-go" /></Link>}
              <Link className="cm-btn cm-btn--sm" to="/app/rescue">I did not make this seal</Link>
              <Link className="cm-btn cm-btn--sm" to="/app/renew">Renew my one-time keys</Link>
            </div>
          )}
        </SealState>
      </div></section>}

      {!sealed && (
        <section className="cm-card cm-gap" aria-labelledby="sl-words">
          <div className="cm-card__h"><h2 id="sl-words">1. Your 24 recovery words</h2>{roots ? <Tag kind="LIVE">Ready</Tag> : <Tag kind="WAIT">To do</Tag>}</div>
          <div className="cm-card__pad cm-act">
            <Notice>
              <b>These words are new. They are not your wallet&rsquo;s seed phrase.</b> They make 64 one-time keys (63 for spending, plus the 64th reserved for renewing). Only those keys can move your sealed coins out of a vault.
              If you lose them after your seal is final, you lose the sealed coins. Keep them offline, apart from your wallet seed phrase.
            </Notice>
            {roots ? (
              <>
                <p style={{ margin: 0 }}>{source === 'here' ? 'Your words are saved and confirmed. The keys are ready in this tab.' : 'Read the roots from the offline page.'} The two numbers that identify your keys are <span className="cm-mono">{shorten(roots.rootSha, 8, 6)}</span> and <span className="cm-mono">{shorten(roots.rootKec, 8, 6)}</span>.</p>
                <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={() => { setRoots(null); setLam(null); }}>Start the words again</button></div>
              </>
            ) : (
              <>
                <div className="cm-seg" role="group" aria-label="Where to make the words">
                  <button type="button" aria-pressed={source === 'here'} onClick={() => setSource('here')}>Make them here</button>
                  <button type="button" aria-pressed={source === 'offline'} onClick={() => setSource('offline')}>Make them offline</button>
                </div>
                {source === 'here'
                  ? (address
                    ? <RecoveryMaker address={address} networkLabel={NETWORKS[net].label} onReady={onMade} lead="This page makes the 24 words in your browser. You save them, then confirm three of them." />
                    : <Notice>Connect Adena first. The words are made for your account address.</Notice>)
                  : (
                    <>
                      <OfflineGuide what="Make the words" tab="Make recovery words" why="The offline file makes the 24 words with the internet switched off, shows them once and gives you only the two public roots. This site then never sees the words at all." />
                      <RootsTextBox onValue={(r) => { setLam(null); setRoots(r); }} />
                    </>
                  )}
              </>
            )}
          </div>
        </section>
      )}

      {!sealed && (
        <section className="cm-card cm-gap" aria-labelledby="sl-go">
          <div className="cm-card__h"><h2 id="sl-go">2. Seal</h2></div>
          <div className="cm-card__pad cm-act">
            <div className="cm-sunk" role="group" aria-labelledby="sl-cost">
              <h3 id="sl-cost" style={{ margin: '0 0 8px', font: '650 17px var(--cm-body)' }}>What it costs and what changes</h3>
              <ul className="cm-steps-list" style={{ margin: 0 }}>
                <li><b>Cost:</b> about 1.6 GNOT as a storage deposit, plus a network fee of about {(calls.gasFeeFor(calls.GAS.key) / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} GNOT (the app sets a safe gas limit; a seal uses 10M to 24M gas). The deposit is not returned, because nothing removes a seal.</li>
                <li><b>From that moment</b>, withdrawals from the vault with your wallet key stop.</li>
                <li><b>For {blocksToWords(win.K, secs)}</b> ({win.K.toLocaleString('en-US')} blocks on {NETWORKS[net].label}) nobody can withdraw, you included.</li>
                <li><b>After that</b>, only your 24 recovery words can.</li>
              </ul>
            </div>
            <p style={{ margin: 0 }}>One transaction from your wallet. It reveals nothing about your wallet seed phrase.</p>
            {w.session && !v.notDeployed && <BuildBar progress={null} label="" />}
            <div className="cm-act__go">
              <button type="button" className="cm-btn cm-btn--primary" disabled={!!why || tx.busy} onClick={() => roots && tx.review(calls.sealWithKey(roots.rootSha, roots.rootKec, win.K, blocksToWords(win.K, secs)))}>
                Seal my account<ArrowRight size={18} aria-hidden className="cm-go" />
              </button>
              <GateLine why={why} />
            </div>
            {tx.node}
          </div>
        </section>
      )}

      {sealed && v.s && !v.s.final && mine && (
        <Notice role="status">
          <b>Your seal is on chain and not final yet.</b> It becomes final at block {v.s.finalHeight.toLocaleString('en-US')}
          {v.left !== undefined ? `, in ${v.left.toLocaleString('en-US')} blocks (${blocksToWords(v.left, secs)})` : ''}. Until then your 24 words cannot move coins out of a vault. Keep them safe.
          {v.left !== undefined && address && <div className="cm-act__go" style={{ marginTop: 10 }}><ReminderButton address={address} blocksLeft={v.left} secondsPerBlock={secs} finalHeight={v.s.finalHeight} /></div>}
        </Notice>
      )}
    </>
  );
}
