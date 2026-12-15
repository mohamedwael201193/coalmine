import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Outcome, Stage } from './useStagedAction';

const ROUTE = 'M 30 70 C 150 12, 270 128, 400 70 S 650 12, 770 70';

/**
 * The action theatre: named stages, a route from "you" to the realm that draws as real events land, a
 * travelling token, a live status line with real elapsed seconds, and three designed endings.
 * It lives inside the card where the action started; nothing covers the page.
 */
export function ActionTheatre({ title, from, to, stages, idx, outcome, startedAt, receipt, onClose }: {
  title: string; from: string; to: string; stages: readonly Stage[]; idx: number; outcome: Outcome | null; startedAt: number;
  receipt?: ReactNode; onClose?: () => void;
}) {
  const still = useReducedMotion();
  const [now, setNow] = useState(Date.now());
  const done = !!outcome;
  useEffect(() => {
    if (done || idx < 0) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [done, idx]);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (outcome) head.current?.focus(); }, [outcome]);
  if (idx < 0) return null;

  const good = outcome?.kind === 'ok' || outcome?.kind === 'held';
  const progress = good ? 1 : Math.min(1, (idx + 0.5) / stages.length);
  const tone = !outcome ? 'run' : outcome.kind;
  const secs = Math.max(0, Math.round((now - startedAt) / 1000));
  const current = outcome
    ? outcome.kind === 'unknown' ? 'Waiting for the node' : outcome.word
    : stages[idx].label;

  return (
    <section className={`cm-th is-${tone}`} aria-labelledby="cm-th-h">
      <div className="cm-th__top">
        <h3 id="cm-th-h" ref={head} tabIndex={-1} className="cm-th__title">{title}</h3>
        {done && onClose && <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={onClose}>Close</button>}
      </div>

      <div className="cm-th__route" aria-hidden>
        <svg viewBox="0 0 800 140" preserveAspectRatio="none">
          <path d={ROUTE} className="cm-th__track" />
          <motion.path d={ROUTE} className="cm-th__ink" pathLength={1} strokeDasharray="1 1"
            initial={false} animate={{ strokeDashoffset: 1 - progress }} transition={{ duration: still ? 0 : 0.7, ease: [0.65, 0, 0.35, 1] }} />
        </svg>
        <span className="cm-th__node cm-th__node--from">{from}</span>
        <span className="cm-th__node cm-th__node--to">{to}</span>
        <span className="cm-th__token" style={{ offsetPath: `path('${ROUTE}')`, offsetDistance: `${progress * 100}%` } as CSSProperties} />
      </div>

      <ol className="cm-th__stages" role="progressbar" aria-valuemin={0} aria-valuemax={stages.length}
        aria-valuenow={good ? stages.length : idx} aria-valuetext={current}>
        {stages.map((s, i) => {
          const st = good || i < idx ? 'done' : i === idx ? (outcome ? (outcome.kind === 'bad' ? 'bad' : 'wait') : 'now') : 'todo';
          return (
            <li key={s.key} className={`is-${st}`}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
                <circle cx="12" cy="12" r="10" className="cm-th__ring" />
                {st === 'done' && <motion.path d="M7 12.5l3.2 3.2L17 9" pathLength={1} strokeDasharray="1 1" initial={still ? false : { strokeDashoffset: 1 }} animate={{ strokeDashoffset: 0 }} transition={{ duration: 0.35 }} />}
                {st === 'bad' && <path d="M8 8l8 8M16 8l-8 8" />}
                {st === 'wait' && <path d="M12 7v5l3 2" />}
                {st === 'now' && <circle cx="12" cy="12" r="10" className="cm-th__spin" pathLength={1} />}
              </svg>
              <span>{s.label}</span>
            </li>
          );
        })}
      </ol>

      <p className="cm-th__status" role="status" aria-live="polite">
        <b>{current}</b>
        <span className="cm-num">{done ? `${secs} s in total` : `${secs} s`}</span>
      </p>

      {outcome && good && (
        <div className="cm-th__end">
          <div className={`cm-stamp cm-stamp--in ${outcome.kind === 'held' ? 'cm-stamp--held' : 'cm-stamp--held'}`} role="img" aria-label={outcome.word}>
            <span>{outcome.word}</span>{outcome.sub && <small>{outcome.sub}</small>}
          </div>
          {receipt}
        </div>
      )}
      {outcome?.kind === 'bad' && (
        <div className="cm-th__end" role="alert">
          <div className="cm-stamp cm-stamp--thief cm-stamp--in"><span>{outcome.word}</span></div>
          <div className="cm-th__why">
            <p>{outcome.reason}</p>
            {outcome.next && <button type="button" className="cm-btn cm-btn--sm" onClick={outcome.next.onClick}>{outcome.next.label}</button>}
          </div>
        </div>
      )}
      {outcome?.kind === 'unknown' && (
        <div className="cm-th__end">
          <div className="cm-stamp cm-stamp--wait cm-stamp--in"><span>Not confirmed yet</span></div>
          <div className="cm-th__why">
            <p>{outcome.reason} Nothing is sent again automatically.</p>
            {outcome.check && <button type="button" className="cm-btn cm-btn--sm" onClick={outcome.check}>Check status</button>}
          </div>
        </div>
      )}
    </section>
  );
}

/** A printed receipt: every line is a real value from the response. */
export function Receipt({ heading, lines, action }: { heading: string; lines: { k: string; v: ReactNode }[]; action?: ReactNode }) {
  const still = useReducedMotion();
  return (
    <div className="cm-rcpt">
      <div className="cm-rcpt__slot" aria-hidden />
      <div className="cm-rcpt__clip">
        <motion.div className="cm-rcpt__paper" initial={still ? false : { y: '-102%' }} animate={{ y: '0%' }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.35 }}>
          <p className="cm-rcpt__h">{heading}</p>
          <dl>
            {lines.map((l) => <div key={l.k}><dt>{l.k}</dt><dd>{l.v}</dd></div>)}
          </dl>
          {action && <div className="cm-rcpt__act">{action}</div>}
        </motion.div>
      </div>
    </div>
  );
}
