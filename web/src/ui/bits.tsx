import { animate, motion, useInView, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type TagKind = 'LIVE' | 'RECORDED' | 'ILLUSTRATION' | 'WAIT' | 'PENDING';

const TAG_WORD: Record<TagKind, string> = { LIVE: 'Live', RECORDED: 'Recorded', ILLUSTRATION: 'Illustration', WAIT: 'Waiting', PENDING: 'Pending' };

/** Source tag: every figure on the site says where it came from. */
export function Tag({ kind, title, children }: { kind: TagKind; title?: string; children?: ReactNode }) {
  return (
    <span className={`cm-tag cm-tag--${kind.toLowerCase()}`} title={title}>
      {kind === 'LIVE' && <i className="cm-pulse" aria-hidden />}
      {children ?? TAG_WORD[kind]}
    </span>
  );
}

/**
 * Count-up that never shows a false 0: it renders the final value at once when it is already on screen or
 * reduced motion is on, and the screen reader always reads the final value.
 */
export function Count({ to, className, format = (n: number) => Math.round(n).toLocaleString('en-US') }: {
  to: number; className?: string; format?: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const still = useReducedMotion();
  const [val, setVal] = useState(to);
  const ran = useRef(false);
  useEffect(() => {
    if (!seen) return;
    if (still || ran.current || to === 0) { setVal(to); return; }
    ran.current = true;
    const c = animate(to * 0.6, to, { duration: 1.1, ease: [0.16, 1, 0.3, 1], onUpdate: setVal });
    return () => c.stop();
  }, [seen, to, still]);
  return (
    <span ref={ref} className={`cm-num ${className ?? ''}`}>
      <span aria-hidden>{format(val)}</span>
      <span className="cm-sr">{format(to)}</span>
    </span>
  );
}

/** Word-by-word masked rise. The whole phrase stays in aria-label. `immediate` for anything above the fold. */
export function Rise({ text, as = 'h2', className, delay = 0, immediate, id }: {
  text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; className?: string; delay?: number; immediate?: boolean; id?: string;
}) {
  const still = useReducedMotion();
  const El = motion[as];
  let n = 0;
  return (
    <El
      id={id}
      className={className}
      initial={still || immediate ? 'show' : 'hide'}
      {...(immediate ? {} : { whileInView: 'show', viewport: { once: true, amount: 0.3 } })}
      aria-label={text.replace(/\n/g, ' ')}
    >
      <span aria-hidden>
        {text.split('\n').map((line, li, all) => (
          <span key={li}>
            {line.split(' ').map((w, i) => {
              const k = n++;
              return (
                <span key={i}>{i > 0 && ' '}<span className="cm-rise-mask">
                  <motion.span
                    style={{ display: 'inline-block' }}
                    variants={{ hide: { y: '106%' }, show: { y: '0%', transition: { duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: delay + k * 0.045 } } }}
                  >
                    {w}
                  </motion.span>
                </span></span>
              );
            })}
            {li < all.length - 1 && <br />}
          </span>
        ))}
      </span>
    </El>
  );
}

/** Reveal that always ends visible: on-screen check at mount, observer, and a timed fallback. */
export function Reveal({ children, className, delay = 0, as = 'div' }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'li' | 'section' }) {
  const still = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(!!still);
  useEffect(() => {
    if (on) return;
    const el = ref.current;
    const r = el?.getBoundingClientRect();
    if (r && r.top < innerHeight && r.bottom > 0) { setOn(true); return; }
    const io = el ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setOn(true); }, { threshold: 0.15 }) : null;
    if (io && el) io.observe(el);
    const t = setTimeout(() => setOn(true), 2500);
    return () => { io?.disconnect(); clearTimeout(t); };
  }, [on]);
  const El = motion[as] as typeof motion.div;
  return (
    <El ref={ref} className={className} initial={false} animate={on ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1], delay: on ? delay : 0 }}>
      {children}
    </El>
  );
}

export function Skeleton({ h = 20, w = '100%' }: { h?: number; w?: number | string }) {
  return <div className="cm-skel" style={{ height: h, width: w }} aria-hidden />;
}

export function Notice({ tone = 'warn', children, role }: { tone?: 'warn' | 'err' | 'ok'; children: ReactNode; role?: 'alert' | 'status' }) {
  const Icon = tone === 'err' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={`cm-notice ${tone === 'err' ? 'cm-notice--err' : tone === 'ok' ? 'cm-notice--ok' : ''}`} role={role ?? (tone === 'err' ? 'alert' : 'status')}>
      <Icon size={20} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cm-copy"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* clipboard blocked */ }
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

export function Code({ text }: { text: string }) {
  return <pre className="cm-code">{text}<CopyButton text={text} /></pre>;
}

const DRAW = { off: { strokeDashoffset: 1 }, on: { strokeDashoffset: 0 } };

/** Check glyph that draws itself; `pending` draws a dash (waiting), `bad` a cross. */
export function SvgCheck({ on, pending, bad, size = 28 }: { on: boolean; pending?: boolean; bad?: boolean; size?: number }) {
  const still = useReducedMotion();
  const v = on || !!still;
  const tone = bad ? 'var(--cm-thief)' : pending ? 'var(--cm-wait)' : 'var(--cm-held)';
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="20" cy="20" r="17" stroke="var(--cm-line)" />
      <motion.circle cx="20" cy="20" r="17" stroke={tone} pathLength={1} strokeDasharray="1 1"
        variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'}
        transition={{ duration: 0.6, ease: [0.65, 0, 0.35, 1] }} style={{ rotate: -90, transformOrigin: '50% 50%' }} />
      <motion.path d={bad ? 'M14 14l12 12M26 14 14 26' : pending ? 'M13 20h14' : 'M12.5 20.5 18 26l10-11'} stroke={tone} pathLength={1} strokeDasharray="1 1"
        variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'} transition={{ duration: 0.35, delay: v && !still ? 0.45 : 0 }} />
    </svg>
  );
}

/** Network switch, used in the nav, the tour and the app header. */
export function NetSwitch({ net, setNet, compact }: { net: 'testnet' | 'mainnet'; setNet: (n: 'testnet' | 'mainnet') => void; compact?: boolean }) {
  return (
    <div className="cm-seg" role="group" aria-label="Network">
      <button type="button" aria-pressed={net === 'testnet'} onClick={() => setNet('testnet')}>{compact ? 'Testnet' : 'Testnet (Onyx)'}</button>
      <button type="button" aria-pressed={net === 'mainnet'} onClick={() => setNet('mainnet')}>Mainnet</button>
    </div>
  );
}
