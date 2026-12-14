import { MotionConfig } from 'framer-motion';
import Lenis from 'lenis';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Cursor } from './ui/Cursor';

const Landing = lazy(() => import('./pages/Landing'));
const Try = lazy(() => import('./pages/Try'));
const AppPage = lazy(() => import('./pages/AppPage'));
const Judges = lazy(() => import('./pages/Judges'));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) { el.scrollIntoView(); return; }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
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
      <Cursor />
      <Suspense fallback={<div style={{ minHeight: '100svh' }} aria-busy />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/try" element={<Try />} />
          <Route path="/app" element={<AppPage />} />
          <Route path="/judges" element={<Judges />} />
          <Route path="/about" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  );
}
