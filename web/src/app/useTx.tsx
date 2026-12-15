import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState, type ReactNode } from 'react';
import { ReviewSheet } from './ReviewSheet';
import { useWallet } from './wallet';
import { ActionTheatre, Receipt } from '../ui/theatre/ActionTheatre';
import { plainError, useStagedAction, type Stage } from '../ui/theatre/useStagedAction';
import { useNet } from '../ui/NetContext';
import { realmPath, txUrl, type NetId } from '../chain/networks';
import type { CallSpec } from '../chain/calls';
import { txHeight } from '../chain/rpc';
import { shorten } from '../lib/format';

const STAGES: readonly Stage[] = [
  { key: 'sign', label: 'Sign in Adena' },
  { key: 'block', label: 'Included in a block' },
  { key: 'read', label: 'Realm read back' },
];

export interface LastTx { title: string; func: string; hash: string; height?: string; net: NetId; at: number; addr?: string }
const LAST = 'coalmine.lastTx';
const DONE = 'coalmine.done.v2';

export function lastTx(): LastTx | null {
  try { return JSON.parse(sessionStorage.getItem(LAST) ?? 'null'); } catch { return null; }
}
/** Realm functions this browser session has completed with one wallet on one network, so the journey ticks them for that wallet only. */
export function doneFuncs(net?: NetId, addr?: string): string[] {
  if (!net || !addr) return [];
  try { return (JSON.parse(sessionStorage.getItem(DONE) ?? '{}') as Record<string, string[]>)[`${net}:${addr}`] ?? []; } catch { return []; }
}
function remember(t: LastTx) {
  try {
    sessionStorage.setItem(LAST, JSON.stringify(t));
    if (!t.addr) return;
    const all = JSON.parse(sessionStorage.getItem(DONE) ?? '{}') as Record<string, string[]>;
    const k = `${t.net}:${t.addr}`;
    all[k] = [...new Set([...(all[k] ?? []), t.func])];
    sessionStorage.setItem(DONE, JSON.stringify(all));
  } catch { /* ignore */ }
}

/**
 * One wallet call: review sheet, then the action theatre in the card that started it. Stages advance only on
 * real events: Adena returning, a hash with a height, and the realm being read back. A response without a
 * hash is "not confirmed yet" and is never sent again on its own.
 */
/** Optional read-back after the block: lets a page tell the user what the realm actually did (e.g. a refused Request). */
export type Verify = (spec: CallSpec, res: { hash: string; height?: string }) => Promise<{ word: string; sub?: string } | undefined>;

export function useTx(done: string, verify?: Verify) {
  const w = useWallet();
  const { net } = useNet();
  const qc = useQueryClient();
  const st = useStagedAction(STAGES);
  const [spec, setSpec] = useState<CallSpec | null>(null);
  const [active, setActive] = useState<CallSpec | null>(null);
  const [res, setRes] = useState<{ hash?: string; height?: string } | null>(null);

  const go = useCallback(async (s: CallSpec) => {
    setSpec(null); setActive(s); setRes(null);
    await st.run(async (advance) => {
      const sent = await w.send(s);
      const r = sent.hash && !sent.height ? { ...sent, height: await txHeight(net, sent.hash).catch(() => undefined) } : sent;
      if (!r.hash) return { kind: 'unknown', reason: 'Adena answered without a transaction hash, so the page cannot tell whether it landed.', check: () => { qc.invalidateQueries(); st.reset(); } };
      setRes(r);
      remember({ title: s.title, func: s.func, hash: r.hash, height: r.height, net, at: Date.now(), addr: w.session?.address });
      await advance('block');
      await advance('read');
      await qc.refetchQueries({ type: 'active' }).catch(() => undefined);
      const v = verify ? await verify(s, { hash: r.hash, height: r.height }).catch(() => undefined) : undefined;
      if (v) return { kind: 'ok', word: v.word, sub: v.sub };
      return { kind: 'ok', word: done, sub: r.height ? `Block ${Number(r.height).toLocaleString('en-US')}` : undefined };
    }).catch((e) => ({ kind: 'bad', word: 'Stopped', reason: plainError(e) }));
  }, [st, w, qc, net, done, verify]);

  const node: ReactNode = (
    <>
      {spec && <ReviewSheet spec={spec} busy={false} onConfirm={() => go(spec)} onCancel={() => setSpec(null)} />}
      {active && st.idx >= 0 && (
        <ActionTheatre
          title={active.title}
          from={w.session ? shorten(w.session.address, 6, 4) : 'Your wallet'}
          to={`r/${realmPath(active.realm).split('/').pop()}`}
          stages={STAGES}
          idx={st.idx}
          outcome={st.outcome?.kind === 'bad' ? { ...st.outcome, next: { label: 'Review again', onClick: () => { st.reset(); setSpec(active); } } } : st.outcome}
          startedAt={st.startedAt}
          onClose={() => { st.reset(); setActive(null); }}
          receipt={res?.hash ? (
            <Receipt
              heading={active.title}
              lines={[
                ...active.review.filter((r) => r.strong).map((r) => ({ k: r.k, v: r.v })),
                { k: 'Block', v: res.height ? Number(res.height).toLocaleString('en-US') : 'Not returned' },
                { k: 'Transaction', v: <a href={txUrl(net, res.hash)} target="_blank" rel="noreferrer noopener" className="cm-mono">{shorten(res.hash, 10, 8)}</a> },
              ]}
            />
          ) : undefined}
        />
      )}
    </>
  );
  return { review: setSpec, node, busy: st.busy, session: w.session };
}
