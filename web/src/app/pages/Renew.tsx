import { useState } from 'react';
import { PageHead } from '../common';
import { GateLine, SealState, usedCount, useSealView, useSendGate } from '../sealkit';
import { RecoveryInput, RecoveryMaker } from '../recoveryKit';
import { HelperSend } from '../helperSend';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { Notice } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import * as calls from '../../chain/calls';
import { NETWORKS } from '../../chain/networks';
import type { Lamport } from '../../engine/lamport';
import { ROTATE_LEAF } from '../../engine/adapter';
import { rotateCall } from '../../engine/seal';
import { rootUsedOnChain } from '../../chain/queries';
import { signGuard, tabStore } from '../../lib/signLedger';

export default function Renew() {
  const w = useWallet();
  const { net } = useNet();
  const addr = w.session?.address;
  const v = useSealView(addr, true);
  const s = v.s;
  const [old, setOld] = useState<Lamport | null>(null);
  const [fresh, setFresh] = useState<{ lam: Lamport } | null>(null);
  const [signed, setSigned] = useState<{ spec: calls.CallSpec } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [method, setMethod] = useState<'adena' | 'key'>('adena');
  const gate = useSendGate('seal', v.notDeployed ? false : undefined);
  const tx = useTx('Renewed');
  const left = s ? 63 - usedCount(s.leafMask & ((1n << 63n) - 1n)) : 0;
  const rootsOk = !old || !s || (old.rootShaHex === s.rootSha && old.rootKecHex === s.rootKec);

  /**
   * Before the one-time signature: the OLD roots must be bound to a seal (RootUsed true) and the NEW roots must be
   * unused by every account (RootUsed false). The signature then goes through the tab's guard: key 63 signs one message only.
   */
  const sign = async () => {
    if (!old || !fresh || !s || !addr) return;
    setErr(null);
    try {
      const newSha = fresh.lam.rootShaHex, newKec = fresh.lam.rootKecHex;
      const leaf = ROTATE_LEAF;
      if (!(await rootUsedOnChain(net, old.rootShaHex)) || !(await rootUsedOnChain(net, old.rootKecHex))) {
        throw new Error('The current words do not belong to any seal on the chain. Check the words.');
      }
      if ((await rootUsedOnChain(net, newSha)) || (await rootUsedOnChain(net, newKec))) {
        throw new Error('These new roots were already used by an account, so the chain refuses them. Make new words.');
      }
      const c = rotateCall(old, { chainId: NETWORKS[net].chainId, addr, epoch: s.epoch, leaf, newRootSha: newSha, newRootKec: newKec, guard: signGuard(tabStore(), old.fingerprint, addr, s.epoch, 'rotate') });
      setSigned({ spec: calls.rotate(addr, newSha, newKec, leaf, c.args) });
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <PageHead title="Renew your keys" sub="A seal has 63 one-time spend keys. Each signs once. Renewing swaps them for a brand-new set made from new recovery words; the 64th key is reserved for this, so renewing always works." />
      {!addr ? <div className="cm-card cm-empty"><GateLine why="Signing needs the Adena wallet." /></div> : (
        <>
          <SealState address={addr} />
          {s?.bound && s.final && (
            <Notice tone={left <= 8 ? 'err' : 'warn'}>{left <= 8 ? <b>Only {left} spend keys left. Renew soon. </b> : <>You have {left} of 63 spend keys left, so you do not need this yet. </>}Renewing makes new recovery words; the old words stop working at once.</Notice>
          )}
          {s && !s.bound && <Notice>This account has no seal to renew.</Notice>}
          {s?.bound && !s.final && <Notice>Renewing needs a final seal. Wait until block {s.finalHeight.toLocaleString('en-US')}.</Notice>}
          {s?.bound && s.final && (
            <section className="cm-card cm-gap"><div className="cm-card__pad cm-act">
              <h2 style={{ margin: 0 }}>1. Your current words</h2>
              {!old ? <RecoveryInput address={addr} epoch={s.epoch} onReady={setOld} label="Your current 24 recovery words" hint="Type the 24 words of your current seal. They stay in this tab." /> : rootsOk ? <p style={{ margin: 0 }}>The current words match your seal.</p> : <Notice tone="err">These words are not the ones this account is sealed with. <button type="button" className="cm-linkbtn" onClick={() => setOld(null)}>Type other words</button></Notice>}
              {old && rootsOk && (<>
                <h2 style={{ margin: 0 }}>2. Your new words</h2>
                {!fresh ? <RecoveryMaker address={addr} epoch={s.epoch + 1} networkLabel={NETWORKS[net].label} lead="Make 24 completely new words. They must have nothing in common with the old set." onReady={(lam) => setFresh({ lam })} /> : <p style={{ margin: 0 }}>The new words are saved and confirmed.</p>}
              </>)}
              {old && rootsOk && fresh && (<>
                <h2 style={{ margin: 0 }}>3. Renew</h2>
                {err && <p className="cm-hint cm-hint--bad" role="alert">{err}</p>}
                {!signed ? <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" onClick={sign}>Sign in this browser</button></div> : (<>
                  <div className="cm-seg" role="group" aria-label="How to send">
                    <button type="button" aria-pressed={method === 'adena'} onClick={() => setMethod('adena')}>Send from Adena</button>
                    <button type="button" aria-pressed={method === 'key'} onClick={() => setMethod('key')}>Pay the fee with a one-off key</button>
                  </div>
                  {method === 'adena' ? <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!gate.ok || tx.busy} onClick={() => tx.review(signed.spec)}>Review and send</button><GateLine why={gate.why} /></div> : <HelperSend spec={signed.spec} onSent={() => undefined} />}
                  {tx.node}
                </>)}
              </>)}
            </div></section>
          )}
        </>
      )}
    </>
  );
}
