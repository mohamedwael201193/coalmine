import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { loadNet, saveNet, type NetId } from '../chain/networks';

interface Ctx { net: NetId; setNet: (n: NetId) => void }
const C = createContext<Ctx>({ net: 'testnet', setNet: () => {} });

export function NetProvider({ children }: { children: ReactNode }) {
  const [net, set] = useState<NetId>(loadNet);
  const setNet = useCallback((n: NetId) => { saveNet(n); set(n); }, []);
  const v = useMemo(() => ({ net, setNet }), [net, setNet]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export const useNet = () => useContext(C);
