import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { connectAdena, restoreAdena, doCall, hasAdena, type CallResult, type WalletSession } from '../chain/adena';
import type { CallSpec } from '../chain/calls';
import { useNet } from '../ui/NetContext';
import { netLive } from '../chain/networks';

interface Ctx {
  session: WalletSession | null;
  connecting: boolean;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  send: (spec: CallSpec) => Promise<CallResult>;
  installed: boolean;
}

const C = createContext<Ctx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { net } = useNet();
  const [session, setSession] = useState<WalletSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Adena injects window.adena after the page has rendered, so detect it reactively.
  const [installed, setInstalled] = useState<boolean>(hasAdena());
  useEffect(() => {
    if (installed) return;
    const t = setInterval(() => { if (hasAdena()) { setInstalled(true); clearInterval(t); } }, 300);
    const stop = setTimeout(() => clearInterval(t), 15000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [installed]);
  // If the site is already allowed in Adena, pick the account up without a popup.
  useEffect(() => {
    if (!installed || session) return;
    let live = true;
    restoreAdena(net).then((r) => { if (live && r) setSession(r); }).catch(() => undefined);
    return () => { live = false; };
  }, [installed, net]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(async () => {
    setConnecting(true); setError(null);
    try { setSession(await connectAdena(net)); } catch (e) { setError((e as Error).message); } finally { setConnecting(false); }
  }, [net]);
  const disconnect = useCallback(() => setSession(null), []);
  const send = useCallback(async (spec: CallSpec) => {
    if (!netLive(net)) throw new Error('Mainnet is pending: the v3 realms are not recorded as live on gnoland-1 yet, so this app sends nothing there.');
    if (!session) throw new Error('Connect Adena first');
    return doCall(net, session, spec);
  }, [net, session]);

  const v = useMemo(() => ({ session, connecting, error, connect, disconnect, send, installed }), [session, installed, connecting, error, connect, disconnect, send]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export function useWallet(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('WalletProvider missing');
  return c;
}
