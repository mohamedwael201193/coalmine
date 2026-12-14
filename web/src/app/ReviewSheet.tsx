import { useEffect, useRef } from 'react';
import type { CallSpec } from '../chain/calls';

export function ReviewSheet({ spec, busy, onConfirm, onCancel }: { spec: CallSpec; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const prev = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onCancel(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const f = box.current.querySelectorAll<HTMLElement>('button, summary, a[href], [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [onCancel]);
  const raw = JSON.stringify({ pkg_path: spec.realm, func: spec.func, args: spec.args, send: spec.sendUgnot ? `${spec.sendUgnot}ugnot` : '', gasWanted: spec.gasWanted }, null, 2);
  return (
    <div className="cm-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} className="cm-dialog" role="dialog" aria-modal="true" aria-labelledby="rs-h">
        <h2 id="rs-h">{spec.title}</h2>
        <dl className="cm-kv">
          {spec.review.map((r) => (<div key={r.k} style={{ display: 'contents' }}><dt>{r.k}</dt><dd className={`cm-mono ${r.strong ? 'is-strong' : ''}`}>{r.v}</dd></div>))}
        </dl>
        {spec.warning && <div style={{ marginTop: 14 }} className="cm-notice">{spec.warning}</div>}
        <details style={{ marginTop: 14 }}><summary style={{ cursor: 'pointer', minHeight: 32 }}>Exact call payload</summary><pre className="cm-pre">{raw}</pre></details>
        <div className="cm-dialog__row">
          <button ref={ok} type="button" className="cm-btn cm-btn--primary" disabled={busy} onClick={onConfirm}><span>{busy ? 'Waiting for Adena...' : 'Sign in Adena'}</span></button>
          <button type="button" className="cm-btn" onClick={onCancel} disabled={busy}><span>Cancel</span></button>
        </div>
      </div>
    </div>
  );
}
