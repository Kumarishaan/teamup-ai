import { createContext, useContext, useEffect, useState } from 'react';
import { isOnline, onNetworkChange } from '@/lib/native/network';

const NetworkContext = createContext({ online: true });

export function NetworkProvider({ children }) {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    isOnline().then(setOnline);
    return onNetworkChange(setOnline);
  }, []);
  return <NetworkContext.Provider value={{ online }}>{children}</NetworkContext.Provider>;
}

export const useNetwork = () => useContext(NetworkContext);
