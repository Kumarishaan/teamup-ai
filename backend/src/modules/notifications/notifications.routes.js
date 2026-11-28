import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { PLATFORMS } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { idParams, pageMeta, pagination, queryBool, validate } from '../../utils/validation.js';
import * as service from './notifications.service.js';
import { registerDeviceToken, unregisterDeviceToken } from './push.service.js';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const serialize = (n) => ({
  id: String(n._id),
  type: n.type,
  title: n.title,
  message: n.message,
  entityType: n.entityType ?? null,
  entityId: n.entityId ? String(n.entityId) : null,
  link: n.link ?? null,
  isRead: n.isRead,
  createdAt: n.createdAt,
});

notificationsRouter.get(
  '/',
  validate({ query: z.object({ ...pagination, unreadOnly: queryBool }) }),
  async (req, res) => {
    const { page, limit, unreadOnly } = req.valid.query;
    const { items, total, unread } = await service.listNotifications(req.userId, { page, limit, unreadOnly });
    sendSuccess(res, { data: items.map(serialize), meta: { ...pageMeta(page, limit, total), unread } });
  },
);

notificationsRouter.get('/unread-count', async (req, res) => {
  sendSuccess(res, { data: { unread: await service.unreadCount(req.userId) } });
});

notificationsRouter.post('/read-all', async (req, res) => {
  sendSuccess(res, { data: { updated: await service.markAllRead(req.userId) } });
});

notificationsRouter.patch('/:id/read', validate({ params: idParams }), async (req, res) => {
  const n = await service.markRead(req.userId, req.valid.params.id);
  if (!n) throw ApiError.notFound('Notification not found');
  sendSuccess(res, { data: serialize(n) });
});

// ─── Push device tokens ───────────────────────────────────────────────
export const devicesRouter = Router();
devicesRouter.use(authenticate);

const tokenBody = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(PLATFORMS).default('android'),
});

devicesRouter.post('/', validate({ body: tokenBody }), async (req, res) => {
  await registerDeviceToken({ userId: req.userId, sessionId: req.session._id, ...req.valid.body });
  sendSuccess(res, { message: 'Device registered for push notifications' });
});

devicesRouter.delete('/', validate({ body: tokenBody.pick({ token: true }) }), async (req, res) => {
  const removed = await unregisterDeviceToken({ userId: req.userId, token: req.valid.body.token });
  sendSuccess(res, { data: { removed } });
});
