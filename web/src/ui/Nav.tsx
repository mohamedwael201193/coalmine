import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Brand } from './Brand';
import { useNet } from './NetContext';

const LINKS: [string, string][] = [
  ['How it works', '/#how'],
  ['Hall of Thieves', '/#thieves'],
  ['Try it', '/practice'],
  ['For judges', '/judges'],
  ['GitHub', 'https://github.com/mohamedwael201193/coalmine'],
];

/** Site nav. Transparent over the coal hero, a white pill once the page scrolls. */
export function Nav({ dark = true }: { dark?: boolean }) {
  const { scrollY } = useScroll();
  const [pill, setPill] = useState(false);
  const [open, setOpen] = useState(false);
  const { net, setNet } = useNet();
  const loc = useLocation();
  useMotionValueEvent(scrollY, 'change', (y) => setPill(y > 40));
  useEffect(() => { setOpen(false); }, [loc.pathname, loc.hash]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open]);
  const onDark = dark && !pill;
  return (
    <>
      <header className={`cm-nav ${pill ? 'is-pill' : ''}`} {...(onDark ? { 'data-dark': true } : {})}>
        <div className="cm-nav__bar">
          <Link to="/" className="cm-nav__home" aria-label="Coalmine, home"><Brand /></Link>
          <nav className="cm-nav__links" aria-label="Site">
            {LINKS.map(([l, h]) => (h.startsWith('http') ? <a key={h} href={h} target="_blank" rel="noreferrer noopener" className="cm-nav__ext">{l}<ArrowUpRight size={14} aria-hidden /></a> : h.startsWith('/#') ? <a key={h} href={h}>{l}</a> : <Link key={h} to={h} aria-current={loc.pathname === h ? 'page' : undefined}>{l}</Link>))}
          </nav>
          <div className="cm-nav__end">
            <button type="button" className="cm-nav__net" onClick={() => setNet(net === 'testnet' ? 'mainnet' : 'testnet')} aria-label={`Reading ${net}. Switch to ${net === 'testnet' ? 'mainnet' : 'testnet'}`}>
              {net === 'testnet' ? 'Testnet' : 'Mainnet'}
            </button>
            <Link className="cm-btn cm-btn--primary cm-btn--sm cm-nav__cta" to="/app"><span>Open the app</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
            <button type="button" className="cm-nav__menu" aria-expanded={open} aria-controls="cm-menu" aria-label="Menu" onClick={() => setOpen(true)}><Menu size={22} aria-hidden /></button>
          </div>
        </div>
      </header>
      <AnimatePresence>
        {open && (
          <motion.div id="cm-menu" className="cm-menu" data-dark role="dialog" aria-modal="true" aria-label="Menu"
            initial={{ clipPath: 'circle(0% at 94% 4%)' }} animate={{ clipPath: 'circle(150% at 94% 4%)' }} exit={{ clipPath: 'circle(0% at 94% 4%)' }}
            transition={{ duration: 0.5, ease: [0.65, 0, 0.35, 1] }}>
            <div className="cm-menu__top">
              <Brand dark />
              <button type="button" className="cm-menu__close" onClick={() => setOpen(false)} aria-label="Close menu"><X size={24} aria-hidden /></button>
            </div>
            <nav aria-label="Site">
              {LINKS.map(([l, h], i) => (
                <motion.div key={h} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.12 + i * 0.05 }}>
                  {h.startsWith('http') ? <a className="cm-menu__link" href={h} target="_blank" rel="noreferrer noopener" onClick={() => setOpen(false)}>{l}</a> : h.startsWith('/#') ? <a className="cm-menu__link" href={h} onClick={() => setOpen(false)}>{l}</a> : <Link className="cm-menu__link" to={h}>{l}</Link>}
                </motion.div>
              ))}
            </nav>
            <Link className="cm-btn cm-btn--primary" to="/app">Open the app</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
