/**
 * Sends one call from a small one-off key made in this tab, for when the wallet cannot carry the call (a one-time
 * signature is 44 KB of base64) or the person prefers it. The one-time signature is the authority for Spend and
 * Rotate, so the key that sends them only pays the fee. Flow, every step real:
 *   1. the tab makes a random key, 2. Adena sends it a small stated amount, 3. the tab sends the call from it,
 *   4. the tab sends whatever is left back to the connected account.
 * The key is kept in sessionStorage until the leftover is returned, so a reload cannot strand the coins.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Notice } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useWallet } from './wallet';
import { NETWORKS, realmPath, txUrl } from '../chain/networks';
import type { CallSpec } from '../chain/calls';
import * as rpc from '../engine/chain';
import { randomKey, sendAllBack, sendMeasured, type TxRecord } from '../engine/relay';
import { bytesToHex, hexToBytes } from '../lib/hex';
import { shorten, ugnotToGnot } from '../lib/format';
import { plainError } from '../ui/theatre/useStagedAction';
import { hexToB64 } from '../chain/rpc';

/** What the one-off key is funded with. A Spend or Rotate costs a few thousand ugnot; the rest comes back. */
export const HELPER_FUND_UGNOT = 100_000n;

/** Hex hashes become the base64 the explorer link wants. */
const linkHash = (h: string) => (/^[0-9a-f]{64}$/i.test(h) ? hexToB64(h) : h);

const KEY = 'coalmine.helper.v1';
interface Saved { priv: string; address: string; net: string; back: string; funded?: boolean; sent?: boolean }

function load(net: string): Saved | null {
  try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; return s && s.net === net ? s : null; } catch { return null; }
}
function save(s: Saved | null) {
  try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch { /* no storage: still works, only a reload cannot resume */ }
}

type Stage = 'idle' | 'make' | 'fund' | 'arrive' | 'send' | 'back' | 'done';
const LABEL: Record<Stage, string> = {
  idle: '', make: 'Making the one-off key in this tab', fund: 'Sign the small transfer in Adena', arrive: 'Waiting for the transfer to reach the one-off key',
  send: 'Sending your call from the one-off key', back: 'Sending the leftover back to your account', done: 'Done',
};

export function HelperSend({ spec, onSent }: { spec: CallSpec; onSent: (r: { hash: string; height: number; gasUsed: number }) => void }) {
  const w = useWallet();
  const { net } = useNet();
  const n = NETWORKS[net];
  const [stage, setStage] = useState<Stage>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [rec, setRec] = useState<TxRecord | null>(null);
  const [back, setBack] = useState<{ sent: bigint; hash: string } | null>(null);
  const [leftover, setLeftover] = useState<Saved | null>(() => load(net));
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const account = w.session?.address;

  const run = useCallback(async (resume?: Saved) => {
    if (!account) return;
    setErr(null); setRec(null); setBack(null);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    let key = resume;
    try {
      if (!key) {
        setStage('make');
        const k = randomKey();
        key = { priv: bytesToHex(k.priv), address: k.address, net, back: account };
        save(key); setLeftover(key);
      }
      const priv = hexToBytes(key.priv);
      if (!key.funded) {
        setStage('fund');
        await w.sendCoins(key.address, HELPER_FUND_UGNOT);
        key = { ...key, funded: true }; save(key);
      }
      setStage('arrive');
      for (let i = 0; i < 40 && (await rpc.account(n.rpc, key.address, signal)).ugnot === 0n; i++) await new Promise((r) => setTimeout(r, 1500));
      if ((await rpc.account(n.rpc, key.address, signal)).ugnot === 0n) throw new Error('The transfer has not reached the one-off key after a minute. Check Adena, then press "Try again".');
      let r: TxRecord | null = null;
      if (!key.sent) {
        setStage('send');
        const st = await rpc.status(n.rpc, signal);
        r = await sendMeasured({
          rpc: n.rpc, chainId: st.chainId, priv, from: key.address, cap: 200_000_000, floor: 5_000_000, signal,
          msgs: [{ kind: 'call', caller: key.address, pkgPath: realmPath(spec.realm), func: spec.func, args: spec.args }],
        });
        key = { ...key, sent: true }; save(key); setRec(r);
        onSent({ hash: r.hash, height: r.height, gasUsed: r.gasUsed });
      }
      setStage('back');
      const st = await rpc.status(n.rpc, signal);
      const b = await sendAllBack({ rpc: n.rpc, chainId: st.chainId, priv, from: key.address, to: key.back, signal });
      if (b) setBack({ sent: b.sent, hash: b.hash });
      save(null); setLeftover(null);
      setStage('done');
    } catch (e) {
      setErr(plainError(e));
    }
  }, [account, w, net, n.rpc, spec, onSent]);

  const busy = stage !== 'idle' && stage !== 'done' && !err;
  const pending = leftover && !busy;

  return (
    <div className="cm-act">
      <p style={{ margin: 0 }}>
        This tab makes a one-off key, Adena sends it <b>{ugnotToGnot(HELPER_FUND_UGNOT)} GNOT</b>, the key sends your call, and what is left goes back to you.
        The fee is a few thousand ugnot; the key is kept in this tab only until the leftover is back.
      </p>
      {stage !== 'idle' && (
        <p role="status" style={{ margin: 0, fontWeight: 600 }}>{err ? 'Stopped.' : `${LABEL[stage]}${stage === 'done' ? '.' : '…'}`}</p>
      )}
      {err && <Notice tone="err" role="alert">{err}</Notice>}
      {rec && <p className="cm-muted" style={{ margin: 0 }}>Your call landed in block {rec.height.toLocaleString('en-US')}: <a className="cm-mono" href={txUrl(net, linkHash(rec.hash))} target="_blank" rel="noreferrer noopener">{shorten(rec.hash, 10, 8)}</a>, {rec.gasUsed.toLocaleString('en-US')} gas used, fee {ugnotToGnot(BigInt(rec.feeUgnot))} GNOT.</p>}
      {back && <p className="cm-muted" style={{ margin: 0 }}>{ugnotToGnot(back.sent)} GNOT came back to you: <a className="cm-mono" href={txUrl(net, linkHash(back.hash))} target="_blank" rel="noreferrer noopener">{shorten(back.hash, 10, 8)}</a>.</p>}
      <div className="cm-act__go">
        {stage === 'idle' || stage === 'done'
          ? <button type="button" className="cm-btn cm-btn--primary" disabled={!account || busy} onClick={() => void run(pending ? leftover! : undefined)}>{stage === 'done' ? 'Send another' : pending ? 'Finish the earlier send' : 'Send with a one-off key'}</button>
          : err && <button type="button" className="cm-btn cm-btn--primary" onClick={() => void run(load(net) ?? undefined)}>Try again</button>}
      </div>
      {pending && stage === 'idle' && <p className="cm-muted" style={{ margin: 0 }}>An earlier one-off key from this tab still holds coins ({shorten(leftover.address, 8, 5)}). Finishing sends them back to {shorten(leftover.back, 8, 5)}.</p>}
    </div>
  );
}
