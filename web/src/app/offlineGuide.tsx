import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download } from 'lucide-react';
import { Tag } from '../ui/bits';
import { decodeRoots, decodeSealText, decodeEscalate, type EscalateBundle, type Roots, type SealExtra } from '../engine/protocol';
import type { SealBundle } from '../engine/seal';
import { shorten } from '../lib/format';

export const OFFLINE_FILE = '/coalmine-offline.html';

/** The three plain steps, with the download. `what` names the job on this page and `tab` the tab to open. */
export function OfflineGuide({ what, tab, why }: { what: string; tab: string; why?: string }) {
  return (
    <section className="cm-card" aria-labelledby="og-h">
      <div className="cm-card__h"><h2 id="og-h">{what}, on your own computer</h2><Tag kind="LIVE">offline</Tag></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>{why ?? 'A website must never see your seed words. So one small file does this part on your computer with the internet switched off. Your browser itself blocks every network request from it.'}</p>
        <ol className="cm-steps-list">
          <li><b>Save</b> the offline page to your computer.</li>
          <li><b>Turn off the internet</b>, then open the saved file and choose &ldquo;{tab}&rdquo;.</li>
          <li><b>Copy the text it gives you</b>, go back online and paste it here.</li>
        </ol>
        <div className="cm-act__go">
          <a className="cm-btn cm-btn--primary" href={OFFLINE_FILE} download="coalmine-offline.html"><Download size={18} aria-hidden />Download the offline page</a>
          <Link className="cm-btn" to="/practice">Practise first, with test coins<ArrowRight size={18} aria-hidden className="cm-go" /></Link>
        </div>
        <p className="cm-muted" style={{ margin: 0 }}>The file is about 100 KB and has no network access: its Content-Security-Policy (default-src &lsquo;none&rsquo;, connect-src &lsquo;none&rsquo;) is in the first lines of the file, where you can read it. Never type your wallet seed phrase into a page that is online, this one included.</p>
      </div>
    </section>
  );
}

function PasteBox<T>({ id, label, hint, parse, okText, onValue }: {
  id: string; label: string; hint: string; parse: (t: string) => T; okText: (v: T) => string; onValue: (v: T) => void;
}) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);
  const read = (t: string) => {
    setText(t);
    if (!t.trim()) { setMsg(null); return; }
    try { const v = parse(t); setMsg({ bad: false, text: okText(v) }); onValue(v); } catch (e) { setMsg({ bad: true, text: (e as Error).message }); }
  };
  return (
    <div className="cm-field">
      <label className="cm-label" htmlFor={id}>{label}</label>
      <textarea id={id} className="cm-input cm-paste" rows={3} value={text} spellCheck={false} autoComplete="off" onChange={(e) => read(e.target.value)} aria-describedby={`${id}-h`} />
      <p id={`${id}-h`} className={`cm-hint ${msg?.bad ? 'cm-hint--bad' : ''}`} role={msg ? 'status' : undefined}>{msg ? msg.text : hint}</p>
    </div>
  );
}

export function RootsTextBox({ onValue }: { onValue: (r: Roots) => void }) {
  return (
    <PasteBox<Roots>
      id="paste-roots" label="Text from the offline page" hint="It starts with COALMINE-ROOTS-1. It holds two public numbers and no words."
      parse={decodeRoots} okText={(r) => `Read the two roots: ${shorten(r.rootSha, 8, 6)} and ${shorten(r.rootKec, 8, 6)}.`} onValue={onValue}
    />
  );
}

export function SealTextBox({ onValue }: { onValue: (v: { bundle: SealBundle; extra: SealExtra }) => void }) {
  return (
    <PasteBox<{ bundle: SealBundle; extra: SealExtra }>
      id="paste-seal" label="Seed proof text from the offline page" hint="It starts with COALMINE-SEAL-2. It holds public values only: no seed words, no private key."
      parse={decodeSealText} okText={(v) => `Read the seed proof for ${shorten(v.bundle.address, 10, 6)}. The commit hash matches its values.`} onValue={onValue}
    />
  );
}

export function EscalateTextBox({ onValue }: { onValue: (v: EscalateBundle) => void }) {
  return (
    <PasteBox<EscalateBundle>
      id="paste-esc" label="Escalate text from the offline page" hint="It starts with COALMINE-ESCALATE-2. It holds the key m/44'/118', which the call publishes on purpose."
      parse={decodeEscalate} okText={(v) => `Read the escalate text for ${shorten(v.address, 10, 6)}.`} onValue={onValue}
    />
  );
}
