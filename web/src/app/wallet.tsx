import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { connectAdena, doCall, hasAdena, type CallResult, type WalletSession } from '../chain/adena';
import type { CallSpec } from '../chain/calls';
import { useNet } from '../ui/NetContext';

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

  const connect = useCallback(async () => {
    setConnecting(true); setError(null);
    try { setSession(await connectAdena(net)); } catch (e) { setError((e as Error).message); } finally { setConnecting(false); }
  }, [net]);
  const disconnect = useCallback(() => setSession(null), []);
  const send = useCallback(async (spec: CallSpec) => {
    if (!session) throw new Error('Connect Adena first');
    return doCall(net, session, spec);
  }, [net, session]);

  const v = useMemo(() => ({ session, connecting, error, connect, disconnect, send, installed: hasAdena() }), [session, connecting, error, connect, disconnect, send]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export function useWallet(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('WalletProvider missing');
  return c;
}
