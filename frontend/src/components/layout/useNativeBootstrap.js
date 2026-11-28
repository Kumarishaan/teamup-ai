import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api/endpoints';
import { listenForAppLinks, listenForBackButton } from '@/lib/native/appLinks';
import { getPreference } from '@/lib/native/secureStorage';
import { enablePush } from '@/lib/native/push';
import { isNative } from '@/lib/native/platform';

export const PUSH_PREF = 'teamup.pushEnabled';

/** Register the FCM token with the backend (also called on token refresh). */
export function registerPush(navigate) {
  return enablePush({
    onToken: (token, platform) => api.devices.register(token, platform).catch(() => {}),
    onTap: (route) => navigate(route),
  });
}

/** Native-only wiring for the signed-in shell: deep links, back button, push. */
export function useNativeBootstrap() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isNative()) return undefined;
    const offLinks = listenForAppLinks((path) => navigate(path));
    const offBack = listenForBackButton(navigate);
    getPreference(PUSH_PREF).then((v) => {
      if (v === 'true') registerPush(navigate).catch(() => {});
    });
    return () => {
      offLinks();
      offBack();
    };
  }, [navigate]);
}
