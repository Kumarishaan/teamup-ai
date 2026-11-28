import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { isNative } from './platform';

/** Open a URL in the system browser (Android) or same tab (web). Used for GitHub OAuth. */
export async function openExternal(url, { sameTab = true } = {}) {
  if (isNative()) {
    await Browser.open({ url, presentationStyle: 'popover' });
  } else if (sameTab) {
    window.location.assign(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Listen for deep links like teamupai://oauth/github?result=verified.
 * The callback receives an in-app path (e.g. "/verify-github?result=verified").
 */
export function listenForAppLinks(onPath) {
  if (!isNative()) return () => {};
  const handle = App.addListener('appUrlOpen', async ({ url }) => {
    try {
      const u = new URL(url);
      if (u.protocol.startsWith('teamupai') && u.host === 'oauth') {
        await Browser.close().catch(() => {});
        onPath(`/verify-github${u.search}`);
      } else if (u.pathname.startsWith('/join/')) {
        onPath(u.pathname);
      }
    } catch {
      /* ignore malformed links */
    }
  });
  return () => handle.then((h) => h.remove());
}

/** Android hardware back button → history back, or exit at the root. */
export function listenForBackButton(navigate) {
  if (!isNative()) return () => {};
  const handle = App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) navigate(-1);
    else App.exitApp();
  });
  return () => handle.then((h) => h.remove());
}
