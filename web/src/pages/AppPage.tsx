import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bird, FlaskConical, ClipboardCheck, Coins, KeyRound, LayoutGrid, LifeBuoy, Menu, RefreshCw, ScrollText, Stamp, Vault as VaultIcon, Wallet } from 'lucide-react';
import { WalletProvider, useWallet } from '../app/wallet';
import { Brand } from '../ui/Brand';
import { Notice, Skeleton } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { NETWORKS } from '../chain/networks';
import { shorten } from '../lib/format';

const Overview = lazy(() => import('../app/pages/Overview'));
const Vault = lazy(() => import('../app/pages/Vault'));
const Rescue = lazy(() => import('../app/pages/Rescue'));
const Renew = lazy(() => import('../app/pages/Renew'));
const Activity = lazy(() => import('../app/pages/Activity'));
const CanaryPage = lazy(() => import('../app/pages/CanaryPage'));
const Seal = lazy(() => import('../app/pages/Seal'));
const TipJar = lazy(() => import('../app/pages/TipJar'));
const Keys = lazy(() => import('../app/pages/Keys'));

const SECTIONS: { to: string; match: string; label: string; short: string; icon: ReactNode; bottom?: boolean }[] = [
  { to: '/app', match: '/app', label: 'Overview', short: 'Overview', icon: <LayoutGrid aria-hidden />, bottom: true },
  { to: '/app/seal', match: '/app/seal', label: 'Seal', short: 'Seal', icon: <Stamp aria-hidden />, bottom: true },
  { to: '/app/vault/deposit', match: '/app/vault', label: 'Vault', short: 'Vault', icon: <VaultIcon aria-hidden />, bottom: true },
  { to: '/app/rescue', match: '/app/rescue', label: 'Rescue my account', short: 'Rescue', icon: <LifeBuoy aria-hidden />, bottom: true },
  { to: '/app/renew', match: '/app/renew', label: 'Renew keys', short: 'Renew', icon: <RefreshCw aria-hidden /> },
  { to: '/app/activity/thieves', match: '/app/activity', label: 'Activity', short: 'Activity', icon: <ScrollText aria-hidden />, bottom: true },
  { to: '/app/tipjar', match: '/app/tipjar', label: 'Tip jar', short: 'Tips', icon: <Coins aria-hidden /> },
  { to: '/app/keys', match: '/app/keys', label: 'New keys', short: 'Keys', icon: <KeyRound aria-hidden /> },
  { to: '/app/canary', match: '/app/canary', label: 'Canary', short: 'Canary', icon: <Bird aria-hidden /> },
];

function MainnetNotice() {
  const { net, setNet } = useNet();
  if (net === 'testnet') return null;
  return (
    <div style={{ marginBottom: 20 }}>
      <Notice role="status">
        <b>You are on mainnet. These are real GNOT.</b> The realms are not audited. A key seal becomes final after about 24 hours.{' '}
        <Link to="/practice">Try the free practice run first &rarr;</Link>{' '}
        <button type="button" className="cm-linkbtn" onClick={() => setNet('testnet')}>or switch to Testnet</button>
      </Notice>
    </div>
  );
}

/** Adena can be switched to another chain while the app stays on its own. Say so, with one click to follow Adena. */
function AdenaNetNotice() {
  const w = useWallet();
  const { net, setNet } = useNet();
  const id = w.adenaChain ?? w.session?.chainId ?? null;
  const adenaNet = id === NETWORKS.mainnet.chainId ? 'mainnet' : id === NETWORKS.testnet.chainId ? 'testnet' : null;
  if (!w.installed || !adenaNet || adenaNet === net) return null;
  const name = adenaNet === 'mainnet' ? 'Mainnet' : 'Onyx Testnet';
  return (
    <div style={{ marginBottom: 20 }}>
      <Notice tone="warn" role="status">
        <b>Adena is on {name} ({id}), but this app is showing {net === 'mainnet' ? 'Mainnet' : 'Onyx Testnet'}.</b> Balances and seals below are read from the app&rsquo;s network, not Adena&rsquo;s.{' '}
        <button type="button" className="cm-btn cm-btn--sm" onClick={() => setNet(adenaNet)}>Switch app to {name}</button>
      </Notice>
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
  return (
    <aside className="cm-side" data-dark aria-label="App navigation">
      <Link to="/" className="cm-side__brand" aria-label="Coalmine home" onClick={onGo}><Brand dark /></Link>
      <nav className="cm-side__group" aria-label="App sections">
        {SECTIONS.map((x) => (
          <Link key={x.to} to={`${x.to}`} className="cm-navlink" aria-current={cur.to === x.to ? 'page' : undefined} onClick={onGo} title={x.label}>
            {x.icon}<span>{x.label}</span>
          </Link>
        ))}
      </nav>
      <div className="cm-side__sep" />
      <nav className="cm-side__group" aria-label="More">
        <NavLink to="/practice" className="cm-navlink cm-navlink--quiet" onClick={onGo} title="Practice with test coins"><FlaskConical aria-hidden /><span>Practice (testnet)</span></NavLink>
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
  const map: Record<string, string> = { overview: '/app', account: '/app/vault/withdraw', thieves: '/app/activity/thieves', rescues: '/app/activity/seals', canary: '/app/canary', seal: '/app/seal', tipjar: '/app/tipjar' };
  if (tab && map[tab] && tab !== 'overview') return <Navigate to={map[tab]} replace />;
  if (tab) return <Navigate to="/app" replace />;
  return <Overview />;
}

function Shell() {
  const cur = useSection();
  const { net } = useNet();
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
          <MainnetNotice />
          <AdenaNetNotice />
          {(
          <Suspense fallback={<div className="cm-grid"><Skeleton h={56} w="40%" /><Skeleton h={220} /></div>}>
            <Routes>
              <Route index element={<Legacy />} />
              <Route path="vault" element={<Navigate to="/app/vault/deposit" replace />} />
              <Route path="vault/:tab" element={<Vault />} />
              <Route path="seal" element={<Seal />} />
              <Route path="renew" element={<Renew />} />
              <Route path="tipjar" element={<TipJar />} />
              <Route path="rescue" element={<Rescue />} />
              <Route path="activity" element={<Navigate to="/app/activity/thieves" replace />} />
              <Route path="activity/:tab" element={<Activity />} />
              <Route path="keys" element={<Keys />} />
              <Route path="canary" element={<CanaryPage />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
          </Suspense>
          )}
        </div>
      </main>
      <nav className="cm-bnav" aria-label="App sections">
        {SECTIONS.filter((x) => x.bottom).map((x) => (
          <Link key={x.to} to={`${x.to}`} aria-current={cur.to === x.to ? 'page' : undefined}>{x.icon}<span>{x.short}</span></Link>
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
