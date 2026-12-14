import { motion } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { WalletProvider, useWallet } from '../app/wallet';
import { AccountTab, CanaryTab, OverviewTab, RescuesTab, ThievesTab } from '../app/Tabs';
import { useNet } from '../ui/NetContext';
import { Mark } from '../ui/Nav';
import { NETWORKS } from '../chain/networks';
import { shorten } from '../lib/format';
import type { VaultInstance } from '../chain/calls';

type TabId = 'overview' | 'account' | 'thieves' | 'rescues' | 'canary';

const Ico = ({ d }: { d: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
);
const TABS: { id: TabId; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <Ico d={<><rect x="3.5" y="3.5" width="7" height="7" /><rect x="13.5" y="3.5" width="7" height="7" /><rect x="3.5" y="13.5" width="7" height="7" /><rect x="13.5" y="13.5" width="7" height="7" /></>} /> },
  { id: 'account', label: 'Account', icon: <Ico d={<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.7-3.6 3.7-5.5 7-5.5s6.3 1.9 7 5.5" /></>} /> },
  { id: 'thieves', label: 'Thieves', icon: <Ico d={<><path d="M4 8l8-4 8 4v5c0 4-3.4 6.8-8 8-4.6-1.2-8-4-8-8z" /><path d="M9 11l6 4M15 11l-6 4" /></>} /> },
  { id: 'rescues', label: 'Rescues', icon: <Ico d={<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M6.3 6.3l3.6 3.6M14.1 14.1l3.6 3.6M17.7 6.3l-3.6 3.6M9.9 14.1l-3.6 3.6" /></>} /> },
  { id: 'canary', label: 'Canary', icon: <Ico d={<><path d="M9 21h6M10 17h4M12 3v2M5 6l1.5 1.5M19 6l-1.5 1.5" /><path d="M8 17a5 5 0 1 1 8 0z" /></>} /> },
];

type Bp = 'mobile' | 'tablet' | 'desktop';
function useBp(): Bp {
  const calc = (): Bp => (window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop');
  const [bp, setBp] = useState(calc);
  useEffect(() => { const f = () => setBp(calc()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return bp;
}

function WalletCard({ compact }: { compact?: boolean }) {
  const w = useWallet();
  const { net, setNet } = useNet();
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="cm-seg" role="group" aria-label="Network" style={{ justifySelf: 'start' }}>
        <button aria-pressed={net === 'testnet'} onClick={() => setNet('testnet')}>{compact ? 'Test' : 'Testnet'}</button>
        <button aria-pressed={net === 'mainnet'} onClick={() => setNet('mainnet')}>{compact ? 'Main' : 'Mainnet'}</button>
      </div>
      {w.session
        ? <button className="cm-btn cm-btn--sm" onClick={w.disconnect} title="Disconnect"><span className="cm-mono">{shorten(w.session.address, 6, 4)}</span></button>
        : w.installed
          ? <button className="cm-btn cm-btn--sm cm-btn--primary" onClick={w.connect} disabled={w.connecting}><span>{w.connecting ? 'Connecting...' : 'Connect Adena'}</span></button>
          : <a className="cm-btn cm-btn--sm" href="https://adena.app" target="_blank" rel="noreferrer noopener"><span>Get Adena</span></a>}
      {w.error && <span role="alert" style={{ color: 'var(--cm-rust)', fontSize: 13 }}>{w.error}</span>}
    </div>
  );
}

function Shell() {
  const [sp, setSp] = useSearchParams();
  const tab = (TABS.find((t) => t.id === sp.get('tab'))?.id ?? 'overview') as TabId;
  const [inst, setInst] = useState<VaultInstance>('vault');
  const bp = useBp();
  const { net } = useNet();
  const [rail, setRail] = useState(() => { try { return localStorage.getItem('coalmine.rail') === '1'; } catch { return false; } });
  const go = (id: TabId) => setSp({ tab: id }, { replace: false });
  useEffect(() => { document.title = `${TABS.find((t) => t.id === tab)!.label} · Coalmine app`; }, [tab]);

  const body = (
    <main className="cm-main" id="main">
      <div className="cm-top" style={{ marginBottom: 8 }}>
        <div>
          <h1 className="cm-display cm-h2">{TABS.find((t) => t.id === tab)!.label}</h1>
          <p className="cm-muted" style={{ margin: 0 }}>{NETWORKS[net].label}. Everything on this screen is read from the chain; nothing is stored here.</p>
        </div>
      </div>
      <div style={{ marginTop: 20 }}>
        {tab === 'overview' && <OverviewTab inst={inst} setInst={setInst} />}
        {tab === 'account' && <AccountTab inst={inst} setInst={setInst} />}
        {tab === 'thieves' && <ThievesTab inst={inst} setInst={setInst} />}
        {tab === 'rescues' && <RescuesTab inst={inst} setInst={setInst} />}
        {tab === 'canary' && <CanaryTab />}
      </div>
    </main>
  );

  if (bp === 'mobile') {
    return (
      <div className="cm-app">
        <header className="cm-mtop">
          <Link to="/" className="cm-nav__brand" aria-label="Coalmine home"><Mark /></Link>
          <WalletCard compact />
        </header>
        {body}
        <nav className="cm-bottombar" aria-label="App sections">
          {TABS.map((t) => (
            <button key={t.id} className="cm-tabbtn" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>{t.icon}<span>{t.label}</span></button>
          ))}
        </nav>
      </div>
    );
  }
  const railOn = bp === 'tablet' || rail;
  return (
    <div className={`cm-app ${railOn ? 'cm-app--rail' : ''}`}>
      <aside className="cm-side" aria-label="App navigation">
        <Link to="/" className="cm-side__brand" aria-label="Back to Coalmine home"><Mark />{!railOn && 'Coalmine'}</Link>
        <nav style={{ display: 'grid', gap: 4 }} aria-label="App sections">
          {TABS.map((t) => (
            <button key={t.id} className="cm-tabbtn" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)} title={t.label}>
              {tab === t.id && <motion.span layoutId="cm-tabpill" className="cm-tabbtn__pill" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
              {t.icon}{!railOn && <span>{t.label}</span>}
            </button>
          ))}
        </nav>
        <div style={{ borderTop: '1px solid var(--cm-hair)', margin: '10px 4px' }} />
        <Link className="cm-tabbtn" to="/try" title="Try to steal it"><Ico d={<path d="M5 12h12M13 6l6 6-6 6" />} />{!railOn && <span>Try to steal it</span>}</Link>
        <Link className="cm-tabbtn" to="/judges" title="Judges"><Ico d={<path d="M5 12.5l4.5 4.5L19 7.5" />} />{!railOn && <span>Judges</span>}</Link>
        <div style={{ marginTop: 'auto', padding: '10px 4px', borderTop: '1px solid var(--cm-hair)', display: railOn ? 'none' : 'block' }}><WalletCard /></div>
        {bp === 'desktop' && (
          <button className="cm-tabbtn" onClick={() => { const v = !rail; setRail(v); try { localStorage.setItem('coalmine.rail', v ? '1' : '0'); } catch { /* ignore */ } }} aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Ico d={<path d={rail ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />} />{!railOn && <span>Collapse</span>}
          </button>
        )}
      </aside>
      {body}
    </div>
  );
}

export default function AppPage() {
  return (
    <WalletProvider>
      <Shell />
    </WalletProvider>
  );
}
