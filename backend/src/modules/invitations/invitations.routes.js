import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { INVITATION_STATUS } from '../../models/index.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';
import { idParams, objectId, pageMeta, pagination, validate } from '../../utils/validation.js';
import * as service from './invitations.service.js';

const router = Router();
router.use(authenticate, requireVerified);

router.get(
  '/',
  validate({
    query: z.object({
      ...pagination,
      direction: z.enum(['incoming', 'outgoing']).default('incoming'),
      status: z.enum(Object.values(INVITATION_STATUS)).optional(),
    }),
  }),
  async (req, res) => {
    const q = req.valid.query;
    const { items, total } = await service.list(req.userId, q);
    sendSuccess(res, { data: items, meta: pageMeta(q.page, q.limit, total) });
  },
);

const message = z.string().trim().max(1000).default('');

router.post(
  '/',
  writeLimiter,
  validate({
    body: z.object({
      teamId: objectId,
      receiverId: objectId,
      message,
      proposedRole: z.string().trim().max(60).optional(),
    }),
  }),
  async (req, res) => {
    const inv = await service.sendInvitation(req.userId, req.valid.body);
    const [data] = await service.serializeInvitations([inv.toObject()]);
    sendCreated(res, { message: 'Invitation sent', data });
  },
);

router.post(
  '/join-requests',
  writeLimiter,
  validate({ body: z.object({ teamId: objectId, message }) }),
  async (req, res) => {
    const inv = await service.requestToJoin(req.userId, req.valid.body);
    const [data] = await service.serializeInvitations([inv.toObject()]);
    sendCreated(res, { message: 'Join request sent to the team leader', data });
  },
);

router.post(
  '/:id/respond',
  validate({ params: idParams, body: z.object({ action: z.enum(['accept', 'reject']) }) }),
  async (req, res) => {
    const inv = await service.respond(req.userId, req.valid.params.id, req.valid.body.action);
    const [data] = await service.serializeInvitations([inv.toObject()]);
    sendSuccess(res, { message: req.valid.body.action === 'accept' ? 'Accepted' : 'Declined', data });
  },
);

router.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
  const inv = await service.cancel(req.userId, req.valid.params.id);
  const [data] = await service.serializeInvitations([inv.toObject()]);
  sendSuccess(res, { message: 'Request cancelled', data });
});

export default router;
