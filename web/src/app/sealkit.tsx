import { type ReactNode } from 'react';
import { useWallet } from './wallet';
import { Notice, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useChainStatus, useCommit, useSeal, useSealSender, useSecondsPerBlock } from '../chain/queries';
import { blocksToWords, realmPath, realmUrl, REALM_NAME, type RealmKey } from '../chain/networks';
import type { SealState } from '../engine/chain';
import { GNO_ADDR_RE, shorten } from '../lib/format';
import { isHex } from '../lib/hex';

/** Why a button that sends a transaction to `realm` is disabled right now, or null when it can send. */
export function useSendGate(realm: RealmKey, deployed: boolean | undefined) {
  const w = useWallet();
  const why = deployed === false
    ? `${realmPath(realm)} is not on this network yet. This button switches on by itself when it is.`
    : !w.session
      ? 'Signing needs the Adena wallet.'
      : null;
  return { ok: !why, why, w };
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

/** The registry's state for one account, plus what it means in blocks and time. */
export function useSealView(address: string | null | undefined, fast = false) {
  const { net } = useNet();
  const q = useSeal(net, address, fast);
  const st = useChainStatus(net);
  const spb = useSecondsPerBlock(net);
  const s: SealState | undefined = q.data?.state === 'ok' ? q.data.data : undefined;
  const height = st.data?.height;
  const left = s && s.bound && !s.final && height !== undefined ? Math.max(0, s.finalHeight - height) : undefined;
  const ago = s && s.bound && height !== undefined ? Math.max(0, height - s.bindHeight) : undefined;
  return { q, s, height, left, ago, spb, notDeployed: q.data?.state === 'not-deployed', loading: q.isLoading };
}

const KIND_WORD: Record<string, string> = {
  key: 'key seal (one transaction from the account)',
  xpub: 'seed proof (account public key)',
  ancestor: 'seed proof (ancestor key, via Escalate)',
};

/** Live view of one commit in coalseal: when it was seen and from which block it may be revealed. */
export function CommitState({ h }: { h: string }) {
  const { net } = useNet();
  const ok = isHex(h, 32);
  const c = useCommit(net, ok ? h : null);
  const st = useChainStatus(net);
  const spb = useSecondsPerBlock(net);
  if (!ok) return null;
  const d = c.data?.state === 'ok' ? c.data.data : undefined;
  if (c.isLoading) return <p className="cm-muted" style={{ margin: 0 }}>Reading coalseal…</p>;
  if (!d) return null;
  if (!d.found) return <div className="cm-sunk">coalseal has no commit <span className="cm-mono">{shorten(h, 10, 6)}</span> yet <Tag kind="LIVE" />.</div>;
  const left = d.revealFrom !== undefined && st.data ? d.revealFrom - st.data.height : undefined;
  return (
    <div className="cm-sunk">
      Commit seen at block <b className="cm-num">{d.height?.toLocaleString('en-US')}</b>{d.committer ? <> from <span className="cm-mono">{shorten(d.committer, 8, 5)}</span></> : null}.{' '}
      {left !== undefined && left > 0
        ? <>The seed proof can be sent in <b className="cm-num">{left}</b> block{left === 1 ? '' : 's'} ({blocksToWords(left, spb.seconds)}), at block {d.revealFrom?.toLocaleString('en-US')}.</>
        : <>The seed proof can be sent now.</>} <Tag kind="LIVE" />
    </div>
  );
}

/** Live seal state of one address: who sealed it, when, how it ends. Used on the Seal, Vault, Renew and Take back pages. */
export function SealState({ address, compact, children }: { address: string; compact?: boolean; children?: ReactNode }) {
  const { net } = useNet();
  const ok = GNO_ADDR_RE.test(address);
  const v = useSealView(ok ? address : null);
  const sender = useSealSender(net, address, !!v.s?.bound);
  if (!ok) return null;
  if (v.loading) return <p className="cm-muted" style={{ margin: 0 }}>Reading coalseal…</p>;
  if (v.notDeployed) return <Notice>coalseal is not on this network yet, so no account can be sealed here. This page switches on by itself when it is.</Notice>;
  const s = v.s;
  if (!s) return null;
  if (!s.bound) {
    return <div className="cm-sunk"><b>Not sealed.</b> coalseal has no seal for <span className="cm-mono">{shorten(address, 8, 5)}</span>. Its normal key alone can still move coins out of a vault after the delay. <Tag kind="LIVE" /></div>;
  }
  const secs = v.spb.seconds;
  return (
    <div className="cm-seal-state">
      <p style={{ margin: 0 }}>
        <b>{s.final ? 'Sealed, final.' : 'Sealed, not final yet.'}</b>{' '}
        {s.final
          ? `Nothing can change this seal any more, not even the seed (final since block ${s.finalHeight.toLocaleString('en-US')}).`
          : `Until block ${s.finalHeight.toLocaleString('en-US')}${v.left !== undefined ? `, ${v.left.toLocaleString('en-US')} block${v.left === 1 ? '' : 's'} from now (${blocksToWords(v.left, secs)})` : ''}, a proof of the seed can still replace it. Vaults already refuse a normal-key withdrawal.`}{' '}
        <Tag kind="LIVE" />
      </p>
      {!compact && (
        <dl className="cm-kv" style={{ marginTop: 12 }}>
          <dt>Kind</dt><dd>{KIND_WORD[s.kind] ?? s.kind}</dd>
          <dt>Sealed at block</dt><dd className="cm-num">{s.bindHeight.toLocaleString('en-US')}{v.ago !== undefined ? ` (${v.ago.toLocaleString('en-US')} blocks ago, ${blocksToWords(v.ago, secs)})` : ''}</dd>
          {sender.data && <><dt>Sent by</dt><dd className="cm-mono">{sender.data === address ? 'the account itself' : shorten(sender.data, 8, 5)}</dd></>}
          <dt>SHA-256 root</dt><dd className="cm-mono">{shorten(s.rootSha, 12, 8)}</dd>
          <dt>Keccak-256 root</dt><dd className="cm-mono">{shorten(s.rootKec, 12, 8)}</dd>
          <dt>One-time keys</dt><dd className="cm-num">{63 - usedCount(s.leafMask & ((1n << 63n) - 1n))} of 63 spend keys left{s.epoch > 0 ? `, renewed ${s.epoch} time${s.epoch === 1 ? '' : 's'}` : ''}</dd>
        </dl>
      )}
      {children}
      {!compact && <p className="cm-muted" style={{ margin: '8px 0 0', fontSize: 14 }}><a href={realmUrl(net, 'seal', `account/${address}`)} target="_blank" rel="noreferrer noopener">Open this account in {REALM_NAME.seal} on gnoweb</a></p>}
    </div>
  );
}

export function usedCount(mask: bigint): number {
  let n = 0;
  for (let i = 0; i < 64; i++) if (((mask >> BigInt(i)) & 1n) === 1n) n++;
  return n;
}
