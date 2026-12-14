import { animate, motion, useInView, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type TagKind = 'LIVE' | 'RECORDED' | 'ILLUSTRATION';

export function Tag({ kind, title, children }: { kind: TagKind; title?: string; children?: ReactNode }) {
  return (
    <span className={`cm-tag cm-tag--${kind.toLowerCase()}`} title={title}>
      {kind === 'LIVE' && <i className="cm-dot" aria-hidden />}
      {children ?? kind[0] + kind.slice(1).toLowerCase()}
    </span>
  );
}

export function Count({ to, className, format = (n: number) => Math.round(n).toLocaleString('en-US') }: {
  to: number; className?: string; format?: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const still = useReducedMotion();
  const [val, setVal] = useState(still ? to : 0);
  const first = useRef(true);
  useEffect(() => {
    if (!seen) return;
    if (still || !first.current) { setVal(to); return; }
    first.current = false;
    const c = animate(0, to, { duration: 1.4, ease: [0.16, 1, 0.3, 1], onUpdate: setVal });
    return () => c.stop();
  }, [seen, to, still]);
  return <span ref={ref} className={`cm-num ${className ?? ''}`}>{format(val)}</span>;
}

/** Word-by-word masked rise. The whole phrase stays in aria-label. */
export function Rise({ text, as = 'h2', className, delay = 0, immediate }: {
  text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; className?: string; delay?: number; immediate?: boolean;
}) {
  const still = useReducedMotion();
  const El = motion[as];
  return (
    <El
      className={className}
      initial={still ? 'show' : 'hide'}
      {...(immediate ? { animate: 'show' } : { whileInView: 'show', viewport: { once: true, amount: 0.4 } })}
      aria-label={text.replace(/\n/g, ' ')}
    >
      <span aria-hidden>
        {text.split('\n').map((line, li, all) => (
          <span key={li}>
            {line.split(' ').map((w, i) => {
              const n = text.split('\n').slice(0, li).join(' ').split(' ').filter(Boolean).length + i;
              return (
                <span key={i} className="cm-rise-mask">
                  <motion.span
                    style={{ display: 'inline-block' }}
                    variants={{
                      hide: { y: '108%' },
                      show: { y: '0%', transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: delay + n * 0.05 } },
                    }}
                  >
                    {w}
                  </motion.span>
                </span>
              );
            })}
            {li < all.length - 1 && <br />}
          </span>
        ))}
      </span>
    </El>
  );
}

export function Magnetic({ children, strength = 0.28 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return (
    <motion.span
      ref={ref}
      style={{ display: 'inline-block' }}
      animate={pos}
      transition={{ type: 'spring', stiffness: 220, damping: 16, mass: 0.4 }}
      onPointerMove={(e) => {
        if (still || e.pointerType !== 'mouse' || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        setPos({ x: (e.clientX - r.left - r.width / 2) * strength, y: (e.clientY - r.top - r.height / 2) * strength });
      }}
      onPointerLeave={() => setPos({ x: 0, y: 0 })}
    >
      {children}
    </motion.span>
  );
}

export function Skeleton({ h = 20, w = '100%' }: { h?: number; w?: number | string }) {
  return <div className="cm-skel" style={{ height: h, width: w }} aria-hidden />;
}

export function Notice({ tone = 'warn', children, role }: { tone?: 'warn' | 'err' | 'ok'; children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div className={`cm-notice ${tone === 'err' ? 'cm-notice--err' : tone === 'ok' ? 'cm-notice--ok' : ''}`} role={role ?? (tone === 'err' ? 'alert' : 'status')}>
      {children}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cm-btn cm-btn--sm"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* clipboard blocked */ }
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

const DRAW = { off: { strokeDashoffset: 1 }, on: { strokeDashoffset: 0 } };

export function SvgCheck({ on, pending }: { on: boolean; pending?: boolean }) {
  const still = useReducedMotion();
  const v = on || !!still;
  return (
    <svg viewBox="0 0 40 40" className={pending ? 'cm-check__pend' : undefined} aria-hidden>
      <circle cx="20" cy="20" r="17" className="cm-check__track" />
      <motion.circle cx="20" cy="20" r="17" className="cm-check__ring" pathLength={1} strokeDasharray="1 1"
        variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'}
        transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }} style={{ rotate: -90, transformOrigin: '50% 50%' }} />
      {pending ? (
        <motion.path d="M13 20h14" className="cm-check__tick" pathLength={1} strokeDasharray="1 1"
          variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'} transition={{ duration: 0.4, delay: v && !still ? 0.5 : 0 }} />
      ) : (
        <motion.path d="M12.5 20.5 18 26l10-11" className="cm-check__tick" pathLength={1} strokeDasharray="1 1"
          variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'} transition={{ duration: 0.4, delay: v && !still ? 0.55 : 0 }} />
      )}
    </svg>
  );
}

export function Arrow() {
  return <span className="cm-btn__arrow" aria-hidden>{'\u2192'}</span>;
}

/** Two-way infinite marquee; children duplicated. Becomes a wrapped list under reduced motion (CSS). */
export function Marquee({ children, reverse }: { children: ReactNode[]; reverse?: boolean }) {
  return (
    <div className={`cm-marquee ${reverse ? 'cm-marquee--rev' : ''}`}>
      <div className="cm-marquee__track">
        {children}
        {children.map((c, i) => <span key={`d${i}`} aria-hidden style={{ display: 'contents' }}>{c}</span>)}
      </div>
    </div>
  );
}
