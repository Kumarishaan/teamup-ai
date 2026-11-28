import { Network } from '@capacitor/network';
import { isNative } from './platform';

export async function isOnline() {
  if (isNative()) {
    try {
      return (await Network.getStatus()).connected;
    } catch {
      return true;
    }
  }
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/** Subscribe to connectivity changes. Returns an unsubscribe function. */
export function onNetworkChange(callback) {
  if (isNative()) {
    const handle = Network.addListener('networkStatusChange', (s) => callback(s.connected));
    return () => handle.then((h) => h.remove());
  }
  const up = () => callback(true);
  const down = () => callback(false);
  window.addEventListener('online', up);
  window.addEventListener('offline', down);
  return () => {
    window.removeEventListener('online', up);
    window.removeEventListener('offline', down);
  };
}
