import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadNet, saveNet, type NetId } from '../chain/networks';

interface Ctx { net: NetId; setNet: (n: NetId) => void; force: (n: NetId | null) => void }
const C = createContext<Ctx>({ net: 'testnet', setNet: () => {}, force: () => {} });

export function NetProvider({ children }: { children: ReactNode }) {
  const [net, set] = useState<NetId>(loadNet);
  const [forced, force] = useState<NetId | null>(null);
  const setNet = useCallback((n: NetId) => { saveNet(n); set(n); force(null); }, []);
  const v = useMemo(() => ({ net: forced ?? net, setNet, force }), [forced, net, setNet]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export const useNet = () => useContext(C);

/** Shows one network while the calling page is open. The visitor's saved choice is untouched and comes back on leaving. */
export function useForcedNet(n: NetId) {
  const { force } = useNet();
  useEffect(() => { force(n); return () => force(null); }, [force, n]);
}
