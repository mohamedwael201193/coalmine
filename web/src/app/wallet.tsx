import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { connectAdena, restoreAdena, restoreWithin, doCall, doSend, hasAdena, adenaChainId, type CallResult, type WalletSession } from '../chain/adena';
import type { CallSpec } from '../chain/calls';
import { useNet } from '../ui/NetContext';

/** How long the page says "Checking your wallet" at most. After this it falls back to the connect button. */
export const RESTORE_MS = 3000;
/** How long a late answer from Adena is still accepted. */
const RESTORE_LATE_MS = 20000;

interface Ctx {
  session: WalletSession | null;
  connecting: boolean;
  /** True only while a saved session is being looked for, never longer than RESTORE_MS. */
  restoring: boolean;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  send: (spec: CallSpec) => Promise<CallResult>;
  /** A plain GNOT transfer signed in Adena. */
  sendCoins: (to: string, ugnot: bigint) => Promise<CallResult>;
  installed: boolean;
  /** Chain id Adena reports right now (for example gnoland-1), or null. */
  adenaChain: string | null;
}

const C = createContext<Ctx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { net } = useNet();
  const [session, setSession] = useState<WalletSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Adena injects window.adena after the page has rendered, so detect it reactively.
  const [installed, setInstalled] = useState<boolean>(hasAdena());
  // The chain Adena itself is on, re-read every few seconds, so a switch made inside Adena is noticed.
  const [adenaChain, setAdenaChain] = useState<string | null>(null);
  useEffect(() => {
    if (!installed) return;
    let live = true;
    const read = () => { void adenaChainId().then((c) => { if (live) setAdenaChain(c); }); };
    read();
    const t = window.setInterval(read, 3000);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => { live = false; window.clearInterval(t); window.removeEventListener('focus', read); document.removeEventListener('visibilitychange', read); };
  }, [installed, session]);
  // Set once the silent restore has answered, or the RESTORE_MS bound has passed.
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (installed) return;
    const t = setInterval(() => { if (hasAdena()) { setInstalled(true); clearInterval(t); } }, 300);
    const stop = setTimeout(() => clearInterval(t), 15000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [installed]);
  // Bound for the restoring state: without Adena, or with an Adena that never answers, the page stops checking.
  useEffect(() => {
    const t = setTimeout(() => setChecked(true), RESTORE_MS);
    return () => clearTimeout(t);
  }, []);
  // If the site is already allowed in Adena, pick the account up without a popup.
  useEffect(() => {
    if (!installed || session) return;
    let live = true;
    // A slow wallet may answer after the page stopped saying "Checking"; its session is still used.
    restoreWithin(restoreAdena(net), RESTORE_LATE_MS)
      .then((r) => { if (live && r) setSession(r); })
      .catch(() => undefined)
      .finally(() => { if (live) setChecked(true); });
    return () => { live = false; };
  }, [installed, net]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(async () => {
    setConnecting(true); setError(null);
    try {
      const { note, ...ses } = await connectAdena(net);
      setSession(ses);
      if (note) setError(note);
    } catch (e) { setError((e as Error).message); } finally { setConnecting(false); }
  }, [net]);
  const disconnect = useCallback(() => setSession(null), []);
  const send = useCallback(async (spec: CallSpec) => {
    if (!session) throw new Error('Connect Adena first');
    return doCall(net, session, spec);
  }, [net, session]);

  const sendCoins = useCallback(async (to: string, ugnot: bigint) => {
    if (!session) throw new Error('Connect Adena first');
    return doSend(net, session, to, ugnot);
  }, [net, session]);

  const restoring = !checked && !session;
  const v = useMemo(
    () => ({ session, connecting, restoring, error, connect, disconnect, send, sendCoins, installed, adenaChain }),
    [session, installed, connecting, restoring, error, connect, disconnect, send, sendCoins, adenaChain],
  );
  return <C.Provider value={v}>{children}</C.Provider>;
}

export function useWallet(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('WalletProvider missing');
  return c;
}
