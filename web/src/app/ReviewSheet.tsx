import { useEffect, useRef, useState } from 'react';
import type { CallSpec } from '../chain/calls';
import { realmPath } from '../chain/networks';
import { Notice } from '../ui/bits';

export function ReviewSheet({ spec, busy, onConfirm, onCancel }: { spec: CallSpec; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  const [ack, setAck] = useState(false);
  const blocked = !!spec.danger && !ack;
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
  const shown = spec.args.map((a) => (a.length > 200 ? `${a.slice(0, 48)}… (${a.length.toLocaleString('en-US')} characters of base64, the one-time signature)` : a));
  const raw = JSON.stringify({ pkg_path: realmPath(spec.realm), func: spec.func, args: shown, send: spec.sendUgnot ? `${spec.sendUgnot}ugnot` : '', gasWanted: spec.gasWanted }, null, 2);
  return (
    <div className="cm-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} className="cm-dialog" role="dialog" aria-modal="true" aria-labelledby="rs-h">
        <h2 id="rs-h" className="cm-display cm-h3">{spec.title}</h2>
        <p className="cm-muted" style={{ margin: '8px 0 18px' }}>Check these values. Adena opens next and asks you to sign exactly this.</p>
        <dl className="cm-kv">
          {spec.review.map((r) => (<div key={r.k} style={{ display: 'contents' }}><dt>{r.k}</dt><dd className={`cm-mono ${r.strong ? 'is-strong' : ''}`}>{r.v}</dd></div>))}
        </dl>
        {spec.danger && (
          <div style={{ marginTop: 16 }}>
            <Notice tone="err"><b>Read this before you sign.</b> {spec.danger}</Notice>
            <label className="cm-ack">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>I understand that this key becomes public and that I must move everything else this seed holds.</span>
            </label>
          </div>
        )}
        {spec.warning && <div style={{ marginTop: 16 }}><Notice>{spec.warning}</Notice></div>}
        <details className="cm-raw" style={{ marginTop: 12 }}><summary>The exact call Adena will sign</summary><pre className="cm-code">{raw}</pre></details>
        <div className="cm-dialog__acts">
          <button ref={ok} type="button" className="cm-btn cm-btn--primary" disabled={busy || blocked} onClick={onConfirm}>{busy ? 'Waiting for Adena' : blocked ? 'Tick the box first' : 'Sign in Adena'}</button>
          <button type="button" className="cm-btn" onClick={onCancel} disabled={busy}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
