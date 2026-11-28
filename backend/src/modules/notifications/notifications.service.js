import { env } from '../../config/env.js';
import { Notification } from '../../models/index.js';
import { sendPushToUser } from './push.service.js';

/**
 * Create an in-app notification and (best effort) a push notification.
 * `dedupeKey` makes the operation idempotent: a repeated event for the same
 * recipient creates neither a second in-app record nor a second push.
 * Notification failures never break the business operation that triggered them.
 */
export async function notify({ recipient, type, title, message, entityType, entityId, link, dedupeKey }) {
  let doc;
  try {
    doc = await Notification.create({ recipient, type, title, message, entityType, entityId, link, dedupeKey });
  } catch (err) {
    if (err?.code === 11000) return null; // duplicate event
    if (!env.isTest) console.error('[notify] failed:', err.message);
    return null;
  }

  const push = sendPushToUser(recipient, { title, body: message, link, collapseKey: dedupeKey })
    .then((pushStatus) => Notification.updateOne({ _id: doc._id }, { $set: { pushStatus } }))
    .catch(() => {});
  // In tests await delivery so assertions are deterministic; in prod don't block the request.
  if (env.isTest) await push;
  return doc;
}

export async function notifyMany(recipients, payload) {
  const unique = [...new Set(recipients.map(String))];
  await Promise.all(
    unique.map((recipient) =>
      notify({ ...payload, recipient, dedupeKey: payload.dedupeKey ? `${payload.dedupeKey}:${recipient}` : undefined }),
    ),
  );
}

export async function listNotifications(userId, { page, limit, unreadOnly }) {
  const filter = { recipient: userId, ...(unreadOnly ? { isRead: false } : {}) };
  const [items, total, unread] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: userId, isRead: false }),
  ]);
  return { items, total, unread };
}

export function unreadCount(userId) {
  return Notification.countDocuments({ recipient: userId, isRead: false });
}

export async function markRead(userId, id) {
  return Notification.findOneAndUpdate(
    { _id: id, recipient: userId },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true },
  ).lean();
}

export async function markAllRead(userId) {
  const { modifiedCount } = await Notification.updateMany(
    { recipient: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return modifiedCount;
}
