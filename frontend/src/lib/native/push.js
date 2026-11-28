import { PushNotifications } from '@capacitor/push-notifications';
import { isNative, platform } from './platform';

/**
 * Firebase Cloud Messaging via @capacitor/push-notifications.
 * Push is opt-in at build time (VITE_PUSH_ENABLED=true) because Android
 * crashes on register() if google-services.json was not added to the project.
 */
export const pushBuildEnabled = () => import.meta.env.VITE_PUSH_ENABLED === 'true';

export async function pushSupport() {
  if (!isNative()) return { supported: false, reason: 'Push notifications are available in the Android app. In-app notifications still work here.' };
  if (!pushBuildEnabled()) return { supported: false, reason: 'Push notifications are not enabled in this build (Firebase not configured).' };
  return { supported: true };
}

let listenersReady = false;

/**
 * Request permission, register with FCM and report the token via onToken.
 * onTap(route) is called when a notification is tapped.
 * Returns 'granted' | 'denied' | 'unsupported'.
 */
export async function enablePush({ onToken, onTap, onError }) {
  const support = await pushSupport();
  if (!support.supported) return 'unsupported';

  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return 'denied';

  if (!listenersReady) {
    listenersReady = true;
    await PushNotifications.createChannel({
      id: 'teamup_default',
      name: 'Team activity',
      description: 'Invitations, join requests and project updates',
      importance: 4,
    }).catch(() => {});
    // Fires on first registration and whenever FCM rotates the token.
    await PushNotifications.addListener('registration', ({ value }) => onToken?.(value, platform()));
    await PushNotifications.addListener('registrationError', (err) => onError?.(err));
    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const route = action.notification?.data?.route;
      if (typeof route === 'string' && route.startsWith('/app')) onTap?.(route);
    });
  }
  await PushNotifications.register();
  return 'granted';
}

export async function disablePushListeners() {
  if (!isNative() || !pushBuildEnabled()) return;
  listenersReady = false;
  await PushNotifications.removeAllListeners().catch(() => {});
  await PushNotifications.unregister().catch(() => {});
}
