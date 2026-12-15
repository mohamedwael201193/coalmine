import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Notice, Skeleton, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { NETWORKS, realmNet, realmPath, realmSourceUrl, realmUrl, type RealmKey } from '../chain/networks';
import type { VaultInstance } from '../chain/calls';
import type { Loaded } from '../chain/queries';

/** The vault instance lives in the URL (?vault=drill), so a link always opens the same view. */
export function useInst(): [VaultInstance, (v: VaultInstance) => void] {
  const [sp, setSp] = useSearchParams();
  const inst: VaultInstance = sp.get('vault') === 'drill' ? 'drillvault' : 'vault';
  const set = (v: VaultInstance) => {
    const n = new URLSearchParams(sp);
    if (v === 'drillvault') n.set('vault', 'drill'); else n.delete('vault');
    setSp(n, { replace: true });
  };
  return [inst, set];
}

/** Keep ?vault=drill when moving between app pages. */
export function useInstSearch(): string {
  const [sp] = useSearchParams();
  return sp.get('vault') === 'drill' ? '?vault=drill' : '';
}

export function InstanceSwitch() {
  const [inst, setInst] = useInst();
  return (
    <div className="cm-seg" role="group" aria-label="Which vault">
      <button type="button" aria-pressed={inst === 'vault'} onClick={() => setInst('vault')}>Vault</button>
      <button type="button" aria-pressed={inst === 'drillvault'} onClick={() => setInst('drillvault')}>Drill vault</button>
    </div>
  );
}

export function PageHead({ title, sub, aside }: { title: string; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="cm-page-head">
      <div>
        <h1 className="cm-display">{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {aside && <div className="cm-page-head__aside">{aside}</div>}
    </header>
  );
}

export function SubTabs({ base, tabs, current }: { base: string; tabs: { id: string; label: string }[]; current: string }) {
  const s = useInstSearch();
  return (
    <nav className="cm-subtabs" aria-label="Sections">
      {tabs.map((t) => (
        <Link key={t.id} to={`${base}/${t.id}${s}`} aria-current={t.id === current ? 'page' : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}

export function NotDeployed({ realm }: { realm: RealmKey }) {
  const { net } = useNet();
  return (
    <div className="cm-card cm-empty">
      <Tag kind="WAIT">Waiting for the realm</Tag>
      <h3 className="cm-display cm-h3">The {realm} realm is not on {NETWORKS[realmNet(realm, net)].label} yet.</h3>
      <p>The node answers that the package does not exist. Nothing is filled in for it: this view shows the realm's own data from the block it lands.</p>
      <a className="cm-btn cm-btn--sm" href={realmSourceUrl(net, realm)} target="_blank" rel="noreferrer noopener">Read the realm source</a>
    </div>
  );
}

/**
 * The four states every data region has: loading, error, not deployed (the honest empty), and the data.
 */
export function DataState<T>({ q, realm, rows = 3, children }: {
  q: { isLoading: boolean; isError: boolean; data?: Loaded<T>; refetch: () => unknown };
  realm: RealmKey; rows?: number; children: (d: T) => ReactNode;
}) {
  const { net } = useNet();
  if (q.isLoading) return <div className="cm-grid" aria-busy="true">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={72} />)}</div>;
  if (q.isError && !q.data) {
    return (
      <Notice tone="err" role="alert">
        <b>The node did not answer.</b> {NETWORKS[realmNet(realm, net)].rpc} could not be reached for {realmPath(realm)}. The page asks again every 15 seconds.{' '}
        <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={() => q.refetch()}>Ask now</button>
      </Notice>
    );
  }
  if (!q.data) return null;
  if (q.data.state === 'not-deployed') return <NotDeployed realm={realm} />;
  return <>{children(q.data.data)}</>;
}

export function RawRender({ raw, realm }: { raw: string; realm: RealmKey }) {
  const { net } = useNet();
  return (
    <details className="cm-raw cm-card cm-card__pad cm-gap">
      <summary>What the realm says, word for word</summary>
      <pre className="cm-code">{raw}</pre>
      <p className="cm-muted" style={{ margin: '12px 0 0' }}>
        <a href={realmUrl(net, realm)} target="_blank" rel="noreferrer noopener">Open on gnoweb</a>{'  '}
        <a href={realmSourceUrl(net, realm)} target="_blank" rel="noreferrer noopener" style={{ marginLeft: 16 }}>Read the source</a>
      </p>
    </details>
  );
}

export function Stat({ label, value, sub, tag = 'LIVE' }: { label: string; value: ReactNode; sub?: ReactNode; tag?: 'LIVE' | 'RECORDED' }) {
  return (
    <div className="cm-card cm-stat">
      <div className="cm-stat__top"><span>{label}</span><Tag kind={tag} /></div>
      <div className="cm-stat__n">{value}</div>
      {sub && <div className="cm-stat__s">{sub}</div>}
    </div>
  );
}

export const notInRender = 'Not shown by this build';
