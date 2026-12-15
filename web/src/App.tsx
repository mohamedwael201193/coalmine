import { MotionConfig } from 'framer-motion';
import Lenis from 'lenis';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

const Landing = lazy(() => import('./pages/Landing'));
const Try = lazy(() => import('./pages/Try'));
const AppPage = lazy(() => import('./pages/AppPage'));
const Judges = lazy(() => import('./pages/Judges'));
const Practice = lazy(() => import('./pages/Practice'));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (pathname === '/try' || pathname === '/judges' || pathname === '/practice' || pathname.startsWith('/app')) return; // these pages manage their own scroll
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) { el.scrollIntoView(); return; }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

/** Removes the static first paint from index.html once a real page has rendered (two frames later, so nothing flashes). */
function BootDone() {
  useEffect(() => {
    const el = document.getElementById('boot');
    if (!el) return;
    let a = 0, b = 0, t = 0;
    a = requestAnimationFrame(() => { b = requestAnimationFrame(() => { el.classList.add('is-gone'); t = window.setTimeout(() => el.remove(), 300); }); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); clearTimeout(t); };
  }, []);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const smooth = pathname === '/';
  useEffect(() => {
    if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('nolenis')) return;
    const lenis = new Lenis({ lerp: 0.1, anchors: { offset: -80 } });
    let r = 0;
    const raf = (t: number) => { lenis.raf(t); r = requestAnimationFrame(raf); };
    r = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(r); lenis.destroy(); };
  }, [smooth]);
  return (
    <MotionConfig reducedMotion="user">
      <ScrollManager />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/try" element={<Try />} />
          <Route path="/app/*" element={<AppPage />} />
          <Route path="/judges" element={<Judges />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/about" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BootDone />
      </Suspense>
    </MotionConfig>
  );
}
