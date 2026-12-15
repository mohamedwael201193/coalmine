import { useCallback, useRef, useState } from 'react';

export interface Stage { key: string; label: string }
export type Outcome =
  | { kind: 'ok'; word: string; sub?: string }
  | { kind: 'held'; word: string; sub?: string }
  | { kind: 'bad'; word: string; reason: string; next?: { label: string; onClick: () => void } }
  | { kind: 'unknown'; reason: string; check?: () => void };

/** Milliseconds a stage stays readable. It only delays the display of a real event; it never invents one. */
export const MIN_DWELL = 420;

export function useStagedAction(stages: readonly Stage[]) {
  const [idx, setIdx] = useState(-1);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const shownAt = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());

  const advance = useCallback((key: string) => {
    chain.current = chain.current.then(async () => {
      const wait = Math.max(0, MIN_DWELL - (performance.now() - shownAt.current));
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const i = stages.findIndex((s) => s.key === key);
      if (i >= 0) { setIdx(i); shownAt.current = performance.now(); }
    });
    return chain.current;
  }, [stages]);

  const run = useCallback(async (job: (advance: (key: string) => Promise<void>) => Promise<Outcome>) => {
    chain.current = Promise.resolve();
    setOutcome(null); setStartedAt(Date.now()); setIdx(0); shownAt.current = performance.now();
    let out: Outcome;
    try { out = await job(advance); }
    catch (e) { out = { kind: 'bad', word: 'Stopped', reason: plainError(e) }; }
    await chain.current;
    setOutcome(out);
    return out;
  }, [advance]);

  const reset = useCallback(() => { setIdx(-1); setOutcome(null); }, []);
  return { idx, outcome, startedAt, busy: idx >= 0 && !outcome, run, reset };
}

/** Wallet and network errors in plain words. The original message stays when it is already readable. */
export function plainError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/reject|denied|cancel/i.test(m)) return 'You declined the request in Adena. Nothing was sent.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'The request did not reach the server. Check your connection and try again.';
  if (/Adena wallet not found/i.test(m)) return 'Adena is not installed in this browser.';
  return m;
}
