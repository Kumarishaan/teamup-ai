import fs from 'node:fs';
import { env, integrations } from '../../config/env.js';
import { DeviceToken } from '../../models/index.js';

let messagingPromise = null;
let messagingOverride = null;

/** Tests inject a fake messaging client: { sendEachForMulticast(message) }. */
export function setMessagingForTests(mock) {
  messagingOverride = mock;
}

function loadServiceAccount() {
  if (env.firebase.serviceAccountBase64) {
    return JSON.parse(Buffer.from(env.firebase.serviceAccountBase64, 'base64').toString('utf8'));
  }
  return JSON.parse(fs.readFileSync(env.firebase.serviceAccountPath, 'utf8'));
}

/** Lazily initialise the Firebase Admin SDK (server-side credentials only). */
async function getMessaging() {
  if (messagingOverride) return messagingOverride;
  if (!integrations.firebaseConfigured()) return null;
  if (!messagingPromise) {
    messagingPromise = (async () => {
      const { initializeApp, cert, getApps } = await import('firebase-admin/app');
      const { getMessaging: adminMessaging } = await import('firebase-admin/messaging');
      const app = getApps()[0] ?? initializeApp({ credential: cert(loadServiceAccount()) });
      return adminMessaging(app);
    })().catch((err) => {
      console.error('[push] Firebase initialisation failed:', err.message);
      messagingPromise = null;
      return null;
    });
  }
  return messagingPromise;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/**
 * Send a push to every registered device of a user. Returns a status string
 * stored on the in-app notification: SENT | NO_DEVICES | FAILED | DISABLED.
 */
export async function sendPushToUser(userId, { title, body, link, collapseKey }) {
  const messaging = await getMessaging();
  if (!messaging) return 'DISABLED';

  const devices = await DeviceToken.find({ user: userId }).select('token').lean();
  if (!devices.length) return 'NO_DEVICES';
  const tokens = devices.map((d) => d.token);

  try {
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: { route: link || '/app/notifications' },
      android: {
        priority: 'high',
        // Same tag replaces an earlier notification for the same event on the device.
        notification: { channelId: 'teamup_default', ...(collapseKey ? { tag: collapseKey.slice(0, 64) } : {}) },
      },
    });

    const invalid = [];
    response.responses.forEach((r, i) => {
      if (!r.success && INVALID_TOKEN_CODES.has(r.error?.code)) invalid.push(tokens[i]);
    });
    if (invalid.length) await DeviceToken.deleteMany({ token: { $in: invalid } });
    return response.successCount > 0 ? 'SENT' : 'FAILED';
  } catch (err) {
    if (!env.isTest) console.error('[push] send failed:', err.message);
    return 'FAILED';
  }
}

/** Register or move a device token to the current user/session (multi-device). */
export async function registerDeviceToken({ userId, sessionId, token, platform }) {
  return DeviceToken.findOneAndUpdate(
    { token },
    { $set: { user: userId, session: sessionId, platform, lastActiveAt: new Date() } },
    { upsert: true, new: true },
  ).lean();
}

export async function unregisterDeviceToken({ userId, token }) {
  const { deletedCount } = await DeviceToken.deleteOne({ token, user: userId });
  return deletedCount > 0;
}
