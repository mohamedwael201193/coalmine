import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bird, FlaskConical, ClipboardCheck, Coins, KeyRound, LayoutGrid, LifeBuoy, Menu, ScrollText, Stamp, Vault as VaultIcon, Wallet } from 'lucide-react';
import { WalletProvider, useWallet } from '../app/wallet';
import { useInst, useInstSearch } from '../app/common';
import { Brand } from '../ui/Brand';
import { Notice, Skeleton, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { DRILL_NET, NETWORKS, netLive } from '../chain/networks';
import { shorten } from '../lib/format';

const Overview = lazy(() => import('../app/pages/Overview'));
const Vault = lazy(() => import('../app/pages/Vault'));
const Rescue = lazy(() => import('../app/pages/Rescue'));
const Activity = lazy(() => import('../app/pages/Activity'));
const CanaryPage = lazy(() => import('../app/pages/CanaryPage'));
const Seal = lazy(() => import('../app/pages/Seal'));
const TipJar = lazy(() => import('../app/pages/TipJar'));

const SECTIONS: { to: string; match: string; label: string; short: string; icon: ReactNode; bottom?: boolean }[] = [
  { to: '/app', match: '/app', label: 'Overview', short: 'Overview', icon: <LayoutGrid aria-hidden />, bottom: true },
  { to: '/app/seal/commit', match: '/app/seal', label: 'Seal', short: 'Seal', icon: <Stamp aria-hidden />, bottom: true },
  { to: '/app/vault/deposit', match: '/app/vault', label: 'Vault', short: 'Vault', icon: <VaultIcon aria-hidden />, bottom: true },
  { to: '/app/rescue/start', match: '/app/rescue', label: 'Rescue', short: 'Rescue', icon: <LifeBuoy aria-hidden />, bottom: true },
  { to: '/app/activity/thieves', match: '/app/activity', label: 'Activity', short: 'Activity', icon: <ScrollText aria-hidden />, bottom: true },
  { to: '/app/tipjar', match: '/app/tipjar', label: 'Tip jar', short: 'Tips', icon: <Coins aria-hidden /> },
  { to: '/app/canary', match: '/app/canary', label: 'Canary', short: 'Canary', icon: <Bird aria-hidden /> },
];

function MainnetPending() {
  const { net, setNet } = useNet();
  if (net === 'testnet') return null;
  if (netLive(net)) {
    return (
      <div style={{ marginBottom: 20 }}>
        <Notice role="status">
          <b>You are on mainnet. These are real GNOT.</b>{' '}
          The realms are not audited, and a seal is permanent after 1,200 blocks (about 80 minutes). Practise on testnet first. The drill vault is testnet only.{' '}
          <button type="button" className="cm-linkbtn" onClick={() => setNet('testnet')}>Switch to Testnet</button>
        </Notice>
      </div>
    );
  }
  return (
    <div style={{ marginBottom: 20 }}>
      <Notice role="status">
        <Tag kind="PENDING">Mainnet pending</Tag>{' '}
        The v3 realms are not recorded as live on gnoland-1 yet, so this view reads mainnet but sends nothing there. Every flow is live on Onyx.{' '}
        <button type="button" className="cm-linkbtn" onClick={() => setNet('testnet')}>Switch to Testnet</button>
      </Notice>
    </div>
  );
}

/** The drill is Onyx testnet only. On Mainnet its pages show this instead of a realm that does not exist there. */
function DrillTestnetOnly() {
  const { setNet } = useNet();
  const [, setInst] = useInst();
  return (
    <div className="cm-card cm-empty">
      <h3 className="cm-display cm-h3">The drill vault is on Onyx testnet only.</h3>
      <p>Nothing for the drill is read or sent on Mainnet. Switch to Testnet to use it, or open the production vault.</p>
      <div className="cm-row" style={{ justifyContent: 'center' }}>
        <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" onClick={() => setNet(DRILL_NET)}>Switch to Testnet</button>
        <button type="button" className="cm-btn cm-btn--sm" onClick={() => setInst('vault')}>Open the production vault</button>
      </div>
    </div>
  );
}

function useSection() {
  const { pathname } = useLocation();
  return SECTIONS.slice().reverse().find((s) => (s.match === '/app' ? pathname === '/app' || pathname === '/app/' : pathname.startsWith(s.match))) ?? SECTIONS[0];
}

function WalletCard() {
  const w = useWallet();
  const { net, setNet } = useNet();
  return (
    <div className="cm-wallet">
      <div className="cm-seg" role="group" aria-label="Network">
        <button type="button" aria-pressed={net === 'testnet'} onClick={() => setNet('testnet')}>Testnet</button>
        <button type="button" aria-pressed={net === 'mainnet'} onClick={() => setNet('mainnet')}>Mainnet</button>
      </div>
      <div className="cm-wallet__who">
        <i className={`cm-wallet__dot ${w.session ? '' : 'cm-wallet__dot--off'}`} aria-hidden />
        {w.session ? <span className="cm-mono">{shorten(w.session.address, 8, 5)}</span> : <span>{w.restoring ? 'Checking your wallet' : 'No wallet connected'}</span>}
      </div>
      {w.session
        ? <button type="button" className="cm-btn cm-btn--sm" onClick={w.disconnect}>Disconnect</button>
        : w.restoring
          ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" disabled>Checking your wallet</button>
          : w.installed
            ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena'}</button>
            : <a className="cm-btn cm-btn--primary cm-btn--sm" href="https://adena.app" target="_blank" rel="noreferrer noopener">Get Adena</a>}
      {w.error && <p className="cm-wallet__err" role="alert">{w.error}</p>}
    </div>
  );
}

function Side({ onGo, onWallet }: { onGo?: () => void; onWallet?: () => void }) {
  const cur = useSection();
  const s = useInstSearch();
  return (
    <aside className="cm-side" data-dark aria-label="App navigation">
      <Link to="/" className="cm-side__brand" aria-label="Coalmine home" onClick={onGo}><Brand dark /></Link>
      <nav className="cm-side__group" aria-label="App sections">
        {SECTIONS.map((x) => (
          <Link key={x.to} to={`${x.to}${s}`} className="cm-navlink" aria-current={cur.to === x.to ? 'page' : undefined} onClick={onGo} title={x.label}>
            {x.icon}<span>{x.label}</span>
          </Link>
        ))}
      </nav>
      <div className="cm-side__sep" />
      <nav className="cm-side__group" aria-label="More">
        <NavLink to="/practice" className="cm-navlink cm-navlink--quiet" onClick={onGo} title="Practise with test coins"><FlaskConical aria-hidden /><span>Practise (testnet)</span></NavLink>
        <NavLink to="/try" className="cm-navlink cm-navlink--quiet" onClick={onGo} title="Try to steal it"><KeyRound aria-hidden /><span>Try to steal it</span></NavLink>
        <NavLink to="/judges" className="cm-navlink cm-navlink--quiet" onClick={onGo} title="For judges"><ClipboardCheck aria-hidden /><span>For judges</span></NavLink>
      </nav>
      <div className="cm-side__foot">
        <WalletCard />
        {onWallet && <button type="button" className="cm-navlink cm-side__walletbtn" onClick={onWallet} title="Wallet and network" aria-label="Wallet and network"><Wallet aria-hidden /><span>Wallet and network</span></button>}
        <Link to="/" className="cm-navlink cm-navlink--quiet" onClick={onGo} title="Back to site"><ArrowLeft aria-hidden /><span>Back to site</span></Link>
      </div>
    </aside>
  );
}

function Drawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [onClose]);
  return (
    <div className="cm-drawer" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" className="cm-drawer__scrim" aria-label="Close the menu" onClick={onClose} />
      <Side onGo={onClose} />
    </div>
  );
}

/** Old links (/app?tab=account and friends) keep working. */
function Legacy() {
  const [sp] = useSearchParams();
  const tab = sp.get('tab');
  const map: Record<string, string> = { overview: '/app', account: '/app/vault/lookup', thieves: '/app/activity/thieves', rescues: '/app/activity/rescues', canary: '/app/canary', seal: '/app/seal/commit', tipjar: '/app/tipjar' };
  if (tab && map[tab] && tab !== 'overview') return <Navigate to={map[tab]} replace />;
  if (tab) return <Navigate to="/app" replace />;
  return <Overview />;
}

function Shell() {
  const cur = useSection();
  const s = useInstSearch();
  const { net } = useNet();
  const [inst] = useInst();
  const drillOffNet = inst === 'drillvault' && net !== DRILL_NET;
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { document.title = `${cur.label} | Coalmine`; }, [cur]);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="cm-app">
      <Side onWallet={() => setOpen(true)} />
      <header className="cm-mtop" data-dark>
        <Link to="/" aria-label="Coalmine home"><Brand dark /></Link>
        <span className="cm-muted" style={{ fontSize: 14, marginLeft: 'auto' }}>{NETWORKS[net].label.split(' ')[0]}</span>
        <button type="button" className="cm-mtop__menu" aria-label="Open the menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu aria-hidden /></button>
      </header>
      {open && <Drawer onClose={() => setOpen(false)} />}
      <main className="cm-main" id="main">
        <div className="cm-main__inner">
          <MainnetPending />
          {drillOffNet ? <DrillTestnetOnly /> : (
          <Suspense fallback={<div className="cm-grid"><Skeleton h={56} w="40%" /><Skeleton h={220} /></div>}>
            <Routes>
              <Route index element={<Legacy />} />
              <Route path="vault" element={<Navigate to={`/app/vault/deposit${s}`} replace />} />
              <Route path="vault/:tab" element={<Vault />} />
              <Route path="seal" element={<Navigate to="/app/seal/commit" replace />} />
              <Route path="seal/:tab" element={<Seal />} />
              <Route path="tipjar" element={<TipJar />} />
              <Route path="rescue" element={<Navigate to={`/app/rescue/start${s}`} replace />} />
              <Route path="rescue/:tab" element={<Rescue />} />
              <Route path="activity" element={<Navigate to={`/app/activity/thieves${s}`} replace />} />
              <Route path="activity/:tab" element={<Activity />} />
              <Route path="canary" element={<CanaryPage />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
          </Suspense>
          )}
        </div>
      </main>
      <nav className="cm-bnav" aria-label="App sections">
        {SECTIONS.filter((x) => x.bottom).map((x) => (
          <Link key={x.to} to={`${x.to}${s}`} aria-current={cur.to === x.to ? 'page' : undefined}>{x.icon}<span>{x.short}</span></Link>
        ))}
      </nav>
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
