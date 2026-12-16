/**
 * The two places a person meets the 24 recovery words: making them (shown once, saved, three words confirmed) and
 * typing them back (to withdraw or renew). The words live only in this component's state while they are needed.
 * They are never written to storage, never sent anywhere and never logged.
 */
import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { CopyButton, Notice } from '../ui/bits';
import { Lamport } from '../engine/lamport';
import { checkRecoveryWords, newRecoveryWords, pickQuizPositions, recoverySeed } from '../engine/recovery';
import { noteAddress, otherAddresses, tabStore, wordsFingerprint } from '../lib/signLedger';

/** Warns before the tab closes while something that cannot be remembered is on screen. */
export function useLeavePrompt(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', h);
    return () => removeEventListener('beforeunload', h);
  }, [active]);
}

/** The text file a person saves: the words, the account they belong to, and plain warnings. */
export function wordsFile(words: string, address: string | undefined, networkLabel: string): string {
  return [
    'COALMINE RECOVERY WORDS',
    '',
    'These 24 words are NOT your wallet seed phrase. They make the 64 one-time keys that move the coins you sealed.',
    'Anyone who has them can move those coins. If you lose them after your seal is final, the sealed coins are lost.',
    'Keep this file offline (a USB stick or paper), apart from your wallet seed phrase. Never type them into a website except the Coalmine withdraw and renew pages.',
    '',
    `Network: ${networkLabel}`,
    address ? `Account: ${address}` : 'Account: (the account you seal with them)',
    `Made: ${new Date().toISOString().slice(0, 10)}`,
    '',
    ...words.split(' ').map((w, i) => `${String(i + 1).padStart(2, ' ')}. ${w}`),
    '',
  ].join('\n');
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function WordGrid({ words }: { words: string[] }) {
  return (
    <ol className="cm-words" aria-label="Your 24 recovery words, in order">
      {words.map((w, i) => <li key={i} value={i + 1}><span>{w}</span></li>)}
    </ol>
  );
}

/** Builds the keys with a progress bar; resolves with the Lamport object. */
function useBuild() {
  const [progress, setProgress] = useState<number | null>(null);
  /** The keys depend on the account and the epoch (0 for a first seal, c.epoch+1 for renewed roots). */
  const build = async (words: string, address: string, epoch: number): Promise<Lamport> => {
    setProgress(0);
    try { return await Lamport.create(recoverySeed(words), address, epoch, setProgress); } finally { setProgress(null); }
  };
  return { progress, build };
}

/** A warning when these words were already used for another account in this tab. Never blocks: the chain refuses a root bound elsewhere. */
export function SameWordsWarning({ words, address }: { words: string | null; address: string }) {
  if (!words) return null;
  const seed = recoverySeed(words);
  const others = otherAddresses(tabStore(), wordsFingerprint(seed), address);
  if (others.length === 0) return null;
  return (
    <Notice tone="err" role="alert">
      <b>These words were already used for another account</b> ({others.map((a) => `${a.slice(0, 10)}…`).join(', ')}). Use NEW recovery words for each account. Each account has its own keys, but the chain refuses any root that already belongs to another account.
    </Notice>
  );
}

export function BuildBar({ progress, label }: { progress: number | null; label: string }) {
  if (progress === null) return null;
  return (
    <div role="status" style={{ display: 'grid', gap: 6 }}>
      <p style={{ margin: 0, fontWeight: 600 }}>{label} This takes about a second.</p>
      <progress value={progress} max={1} style={{ width: '100%' }} aria-label="Making the one-time keys" />
    </div>
  );
}

/**
 * Make 24 new recovery words, have them saved and three of them typed back, then build the keys.
 * `onReady` receives the key set and the words (the parent should hold the words no longer than it needs them).
 */
export function RecoveryMaker({ address, epoch = 0, networkLabel, onReady, lead }: {
  address: string; epoch?: number; networkLabel: string; onReady: (lam: Lamport, words: string) => void; lead?: string;
}) {
  const [words, setWords] = useState<string | null>(null);
  const [asked, setAsked] = useState<number[]>([]);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { progress, build } = useBuild();
  useLeavePrompt(!!words);
  const list = words ? words.split(' ') : [];

  const make = () => {
    setWords(newRecoveryWords()); setAsked(pickQuizPositions()); setTyped({}); setSaved(false); setErr(null);
  };
  const confirm = async () => {
    if (!words) return;
    const right = asked.every((p) => (typed[p] ?? '').trim().toLowerCase() === list[p]);
    if (!right) { setErr('Those words do not match your copy. Look at the numbers again, or save the words once more.'); return; }
    setErr(null);
    try {
      const lam = await build(words, address, epoch);
      noteAddress(tabStore(), wordsFingerprint(recoverySeed(words)), address);
      const w = words;
      setWords(null); setTyped({}); // the words leave this page
      onReady(lam, w);
    } catch (e) { setErr((e as Error).message); }
  };

  if (!words) {
    return (
      <div className="cm-act">
        <p style={{ margin: 0 }}>{lead ?? 'Your seal needs 24 new words. They are made here, in your browser.'} They are <b>not your wallet&rsquo;s seed phrase</b>.</p>
        <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" onClick={make} disabled={progress !== null}>Make my 24 recovery words</button></div>
        <BuildBar progress={progress} label="Making your 64 one-time keys." />
        {err && <Notice tone="err" role="alert">{err}</Notice>}
      </div>
    );
  }
  const ready = saved && asked.every((p) => (typed[p] ?? '').trim() !== '');
  return (
    <div className="cm-act">
      <Notice tone="err">
        <b>Save these 24 words now. They are shown once and never stored.</b> This page does not keep them, send them or log them. They are not your wallet&rsquo;s seed phrase.
        If you lose them after your seal is final, you lose the sealed coins. Anyone who has them can move those coins.
      </Notice>
      <WordGrid words={list} />
      <div className="cm-act__go">
        <button type="button" className="cm-btn" onClick={() => download('coalmine-recovery-words.txt', wordsFile(words, address, networkLabel))}><Download size={18} aria-hidden />Download as a text file</button>
        <CopyButton text={words} label="Copy the 24 words" />
      </div>
      <label className="cm-ack">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>I saved the words somewhere safe and offline, apart from my wallet seed phrase.</span>
      </label>
      <p style={{ margin: 0 }}><b>Check your copy.</b> Type the words with these numbers. This proves your copy is right.</p>
      <div className="cm-quiz">
        {asked.map((p) => (
          <div className="cm-field" key={p} style={{ marginTop: 0 }}>
            <label className="cm-label" htmlFor={`rw-${p}`}>Word number {p + 1}</label>
            <input id={`rw-${p}`} className="cm-input" value={typed[p] ?? ''} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setTyped({ ...typed, [p]: e.target.value })} />
          </div>
        ))}
      </div>
      {err && <p className="cm-hint cm-hint--bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      <BuildBar progress={progress} label="Making your 64 one-time keys." />
      <div className="cm-act__go">
        <button type="button" className="cm-btn cm-btn--primary" disabled={!ready || progress !== null} onClick={() => void confirm()}>My copy is right</button>
        <button type="button" className="cm-btn cm-btn--quiet" onClick={make} disabled={progress !== null}>Make different words</button>
      </div>
    </div>
  );
}

/** A box to type the 24 recovery words back. Builds the keys once the words check out. */
export function RecoveryInput({ address, epoch = 0, onReady, label = 'Your 24 recovery words', hint }: {
  address: string; epoch?: number; onReady: (lam: Lamport) => void; label?: string; hint?: string;
}) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const { progress, build } = useBuild();
  const live = useRef(0);
  const check = checkRecoveryWords(text);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const go = async () => {
    if (!check.ok) { setErr(check.error); return; }
    setErr(null);
    const id = ++live.current;
    try {
      const lam = await build(check.words, address, epoch);
      noteAddress(tabStore(), wordsFingerprint(recoverySeed(check.words)), address);
      if (id !== live.current) return;
      setText(''); // the words leave this box once the keys exist
      onReady(lam);
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="cm-act">
      <div className="cm-field" style={{ marginTop: 0 }}>
        <label className="cm-label" htmlFor="rw-in">{label}</label>
        <textarea
          id="rw-in" className="cm-input cm-paste" rows={4} value={text} autoComplete="off" autoCapitalize="none" spellCheck={false}
          onChange={(e) => { setText(e.target.value); setErr(null); }} aria-describedby="rw-in-h" aria-invalid={!!err}
        />
        <p id="rw-in-h" className={`cm-hint ${err ? 'cm-hint--bad' : ''}`} role={err ? 'alert' : undefined}>
          {err ?? (hint ?? (words === 0 ? 'Separate the words with spaces. They are used in this tab only and are never sent anywhere.' : check.ok ? 'All 24 words check out.' : `${words} of 24 words so far.`))}
        </p>
      </div>
      {check.ok && <SameWordsWarning words={check.words} address={address} />}
      <BuildBar progress={progress} label="Making your 64 one-time keys from the words." />
      <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={!check.ok || progress !== null} onClick={() => void go()}>Use these words</button></div>
    </div>
  );
}
