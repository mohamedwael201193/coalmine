import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarPlus, Eye, Smartphone } from 'lucide-react';
import { CopyButton, Notice } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useWallet } from './wallet';
import { NETWORKS, realmPath } from '../chain/networks';
import { qeval } from '../chain/rpc';
import { sealStateWith } from '../engine/chain';
import { buildIcs, downloadIcs } from '../lib/reminder';
import { GNO_ADDR, WATCH_POLL_MS, WATCH_TOOL_URL, addWatched, alertSetup, alertText, randomTopic, evaluate, loadWatched, removeWatched, saveWatched, type WatchEntry } from '../lib/watch';
import { shorten } from '../lib/format';

/** The link a reminder or alert opens: the account's page in this app. */
export const accountLink = (address: string): string => `${location.origin}/app/rescue?address=${address}`;

/** "Add a reminder to my calendar": a .ics file for the moment a provisional seal becomes final. */
export function ReminderButton({ address, blocksLeft, secondsPerBlock, finalHeight }: { address: string; blocksLeft: number; secondsPerBlock: number; finalHeight?: number }) {
  const { net } = useNet();
  return (
    <button type="button" className="cm-btn cm-btn--sm" onClick={() => downloadIcs(`coalmine-seal-${address.slice(0, 8)}.ics`, buildIcs({
      address, net, netLabel: NETWORKS[net].label, blocksLeft, secondsPerBlock, now: Date.now(), url: accountLink(address), finalHeight,
    }))}>
      <CalendarPlus size={18} aria-hidden />Add a reminder to my calendar
    </button>
  );
}

interface Alert { id: number; text: string }

/** Watch addresses for a seal. Polls every 30 s while this page is open; nothing runs when the tab is closed. */
export function WatchPanel({ initial }: { initial?: string }) {
  const { net } = useNet();
  const w = useWallet();
  const [list, setList] = useState<WatchEntry[]>(() => loadWatched(localStorage, net));
  const [typed, setTyped] = useState('');
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [perm, setPerm] = useState<NotificationPermission | 'none'>(typeof Notification === 'undefined' ? 'none' : Notification.permission);
  const [last, setLast] = useState<number | null>(null);
  const listRef = useRef(list);
  listRef.current = list;
  const idRef = useRef(0);

  useEffect(() => { setList(loadWatched(localStorage, net)); }, [net]);
  const update = useCallback((next: WatchEntry[]) => { setList(next); saveWatched(localStorage, net, next); }, [net]);

  // adding the account of the page you came from
  useEffect(() => {
    if (initial && GNO_ADDR.test(initial) && !listRef.current.some((e) => e.address === initial)) update(addWatched(listRef.current, initial));
  }, [initial, update]);

  const poll = useCallback(async () => {
    let cur = listRef.current;
    if (cur.length === 0) return;
    const found: Alert[] = [];
    for (const e of cur) {
      try {
        const s = await sealStateWith((x) => qeval(net, realmPath('seal'), x), e.address);
        const v = evaluate(e.snap, { bound: s.bound, rootSha: s.rootSha, rootKec: s.rootKec, final: s.final, finalHeight: s.finalHeight });
        cur = cur.map((x) => (x.address === e.address ? { ...x, snap: v.next } : x));
        if (v.change) {
          const t = alertText(e.address, v.change);
          found.push({ id: ++idRef.current, text: `${t.title}. ${t.body}` });
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try { new Notification(t.title, { body: t.body, tag: `coalmine-${e.address}` }); } catch { /* some browsers only allow it from a service worker */ }
          }
        }
      } catch { /* node or realm unreachable: try again next time, remember nothing new */ }
    }
    if (cur !== listRef.current) update(cur.filter((x) => listRef.current.some((y) => y.address === x.address)));
    if (found.length) setAlerts((a) => [...found, ...a]);
    setLast(Date.now());
  }, [net, update]);

  useEffect(() => {
    void poll();
    const t = window.setInterval(() => void poll(), WATCH_POLL_MS);
    return () => clearInterval(t);
  }, [poll, list.length]);

  const typedOk = GNO_ADDR.test(typed);
  const me = w.session?.address;
  return (
    <section className="cm-card cm-gap" aria-labelledby="wa-h">
      <div className="cm-card__h"><h2 id="wa-h">Watch this account</h2><Eye size={20} aria-hidden /></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>A seal made by a thief becomes final after about a day if nobody answers. Keep this page open and it checks every 30 seconds. If a seal appears on a watched account, or its keys change, it shows an alert here and, if you allow it, a browser notification.</p>
        <Notice><b>It only works while this tab is open.</b> If you close the tab or your computer sleeps, nothing is watching. For a reminder that works when the tab is closed, use the calendar file.</Notice>
        <div className="cm-field" style={{ marginTop: 0 }}>
          <label className="cm-label" htmlFor="wa-addr">Account address</label>
          <input id="wa-addr" className="cm-input" value={typed} placeholder="g1..." spellCheck={false} aria-invalid={typed !== '' && !typedOk} onChange={(e) => setTyped(e.target.value.trim())} />
        </div>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" disabled={!typedOk} onClick={() => { update(addWatched(list, typed)); setTyped(''); }}>Watch this address</button>
          {me && <button type="button" className="cm-btn cm-btn--sm" disabled={list.some((e) => e.address === me)} onClick={() => update(addWatched(list, me))}>Watch my connected account</button>}
          {perm === 'default' && <button type="button" className="cm-btn cm-btn--sm" onClick={() => void Notification.requestPermission().then(setPerm)}>Allow notifications</button>}
        </div>
        {perm === 'denied' && <p className="cm-muted" style={{ margin: 0 }}>Notifications are blocked in this browser. Alerts will still show on this page.</p>}
        {perm === 'none' && <p className="cm-muted" style={{ margin: 0 }}>This browser has no notifications. Alerts will show on this page.</p>}
        {alerts.map((a) => <Notice key={a.id} tone="err" role="alert">{a.text}</Notice>)}
        {list.length > 0 && (
          <ul className="cm-steps-list" style={{ margin: 0 }}>
            {list.map((e) => (
              <li key={e.address}>
                <span className="cm-mono">{shorten(e.address, 10, 6)}</span>{' '}
                {e.snap ? (e.snap.bound ? (e.snap.final ? 'sealed, final' : 'sealed, not final yet') : 'not sealed') : 'checking'}{' '}
                <button type="button" className="cm-linkbtn" onClick={() => update(removeWatched(list, e.address))}>Stop watching</button>
              </li>
            ))}
          </ul>
        )}
        {list.length > 0 && last && <p className="cm-muted" style={{ margin: 0, fontSize: 14 }}>Last check {new Date(last).toLocaleTimeString()}. The list is remembered in this browser only.</p>}
        <PhoneAlerts address={list[0]?.address ?? me ?? (typedOk ? typed : '')} />
      </div>
    </section>
  );
}

/** "Get alerts on your phone": a random ntfy topic and the exact settings for the GitHub workflow. Nothing is sent from here. */
function PhoneAlerts({ address }: { address: string }) {
  const { net } = useNet();
  const [topic, setTopic] = useState<string | null>(null);
  const ok = GNO_ADDR.test(address);
  const setup = topic ? alertSetup(ok ? address : 'g1...your address...', net, topic) : null;
  return (
    <div className="cm-act" style={{ borderTop: '1px solid var(--cm-line, rgba(127,127,127,.3))', paddingTop: 16 }}>
      <h3 style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'center' }}><Smartphone size={18} aria-hidden />Get alerts on your phone</h3>
      <p style={{ margin: 0 }}>For alerts that work while this tab is closed, a free workflow in your own GitHub copy checks every 10 minutes and pushes to your phone through the ntfy app. No server of ours, no sign-up.</p>
      {!setup && <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--sm" onClick={() => setTopic(randomTopic())}>Make my private topic</button></div>}
      {setup && (
        <>
          <ol className="cm-steps-list" style={{ margin: 0 }}>
            <li>Install the ntfy app and subscribe to <a href={setup.subscribeUrl} target="_blank" rel="noreferrer noopener" className="cm-mono" style={{ wordBreak: 'break-all' }}>{setup.subscribeUrl}</a> <CopyButton text={setup.subscribeUrl} /></li>
            <li>Fork the repository on GitHub and copy <span className="cm-mono">tools/watch/coalmine-watch.yml</span> to <span className="cm-mono">.github/workflows/</span>.</li>
            <li>In the fork, under Settings, Secrets and variables, Actions, add these repository variables{ok ? '' : ' (put your own address in COALMINE_ADDR)'}:<pre className="cm-code">{setup.variables}<CopyButton text={setup.variables} /></pre></li>
            <li>Add this as a repository secret:<pre className="cm-code">{setup.secret}<CopyButton text={setup.secret} /></pre></li>
            <li>Or run it on your own computer or a cron job:<pre className="cm-code">{setup.command}<CopyButton text={setup.command} /></pre></li>
          </ol>
          <Notice>Anyone who knows the topic name can read what is sent to it, so keep it to yourself. It tells you, it cannot act for you. GitHub may run the check several minutes late.</Notice>
        </>
      )}
      <p className="cm-muted" style={{ margin: 0, fontSize: 14 }}><a href={WATCH_TOOL_URL} target="_blank" rel="noreferrer noopener">Step-by-step guide on GitHub</a></p>
    </div>
  );
}
