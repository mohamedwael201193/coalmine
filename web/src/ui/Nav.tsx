import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useNet } from './NetContext';
import { Arrow } from './bits';

export const Mark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" fill="#14130f" />
    <path d="M13 5h6v16h-6z" fill="#f3efe5" />
    <rect x="11" y="23" width="10" height="4" fill="#d98a1f" />
  </svg>
);

const LINKS: [string, string][] = [
  ['Story', '/#story'],
  ['Proof', '/#proof'],
  ['Try it', '/try'],
  ['Judges', '/judges'],
];

export function Nav() {
  const { scrollY } = useScroll();
  const [pill, setPill] = useState(false);
  const [open, setOpen] = useState(false);
  const { net, setNet } = useNet();
  useMotionValueEvent(scrollY, 'change', (y) => setPill(y > 40));
  return (
    <>
      <header className={`cm-nav ${pill ? 'is-pill' : ''}`}>
        <div className="cm-nav__bar">
          <Link to="/" className="cm-nav__brand" aria-label="Coalmine home"><Mark />Coalmine</Link>
          <nav className="cm-nav__links" aria-label="Sections">
            {LINKS.map(([l, h]) => (h.startsWith('/#') ? <a key={h} href={h}>{l}</a> : <Link key={h} to={h}>{l}</Link>))}
          </nav>
          <div className="cm-nav__end">
            <button
              type="button" className="cm-nav__net" aria-label={`Network: ${net}. Switch network`}
              onClick={() => setNet(net === 'testnet' ? 'mainnet' : 'testnet')}
              style={{ background: 'none', border: 0, cursor: 'pointer', minHeight: 40 }}
            >
              <i className="cm-dot" aria-hidden />{net === 'testnet' ? 'Testnet' : 'Mainnet'}
            </button>
            <Link className="cm-btn cm-btn--primary cm-btn--sm" to="/app"><span>Open the app</span><Arrow /></Link>
            <button type="button" className="cm-nav__menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><i /><i /></button>
          </div>
        </div>
      </header>
      <AnimatePresence>
        {open && (
          <motion.div className="cm-sheet" data-dark role="dialog" aria-modal="true" aria-label="Menu"
            initial={{ clipPath: 'circle(0% at 92% 4%)' }} animate={{ clipPath: 'circle(150% at 92% 4%)' }} exit={{ clipPath: 'circle(0% at 92% 4%)' }}
            transition={{ duration: 0.55, ease: [0.65, 0, 0.35, 1] }}>
            <button className="cm-sheet__close" onClick={() => setOpen(false)}>Close</button>
            {LINKS.map(([l, h], i) => (
              <motion.span key={h} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.06 }}>
                {h.startsWith('/#')
                  ? <a className="cm-sheet__link" href={h} onClick={() => setOpen(false)}>{l}</a>
                  : <Link className="cm-sheet__link" to={h} onClick={() => setOpen(false)}>{l}</Link>}
              </motion.span>
            ))}
            <div style={{ marginTop: 24 }}><Link className="cm-btn cm-btn--light" to="/app" onClick={() => setOpen(false)}>Open the app</Link></div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
