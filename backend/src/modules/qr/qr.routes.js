import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { joinCodeLimiter } from '../../middleware/rateLimit.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';
import { idParams, validate } from '../../utils/validation.js';
import { serializeInvitations } from '../invitations/invitations.service.js';
import * as qr from './qr.service.js';

/** Mounted at /teams/:id/join-code (leader management). */
export const teamJoinCodeRouter = Router({ mergeParams: true });
teamJoinCodeRouter.use(authenticate, requireVerified);

teamJoinCodeRouter.get('/', validate({ params: idParams }), async (req, res) => {
  const active = await qr.getActive(req.userId, req.valid.params.id);
  if (!active) throw ApiError.notFound('No active invite code. Generate one first.');
  sendSuccess(res, { data: active });
});

teamJoinCodeRouter.post(
  '/',
  validate({
    params: idParams,
    body: z.object({ ttlHours: z.coerce.number().int().min(1).max(720).default(qr.DEFAULT_TTL_HOURS) }),
  }),
  async (req, res) => {
    sendCreated(res, {
      message: 'New invite code generated. Previous codes no longer work.',
      data: await qr.regenerate(req.userId, req.valid.params.id, req.valid.body.ttlHours),
    });
  },
);

teamJoinCodeRouter.delete('/', validate({ params: idParams }), async (req, res) => {
  const revoked = await qr.revoke(req.userId, req.valid.params.id);
  sendSuccess(res, { message: 'Invite code revoked', data: { revoked } });
});

/** Mounted at /join-codes (any verified student). */
export const joinCodesRouter = Router();
joinCodesRouter.use(authenticate, requireVerified, joinCodeLimiter);

const codeBody = z.object({ code: z.string().trim().min(4).max(300) });

joinCodesRouter.post('/resolve', validate({ body: codeBody }), async (req, res) => {
  sendSuccess(res, { data: await qr.resolve(req.userId, req.valid.body.code) });
});

joinCodesRouter.post(
  '/request',
  validate({ body: codeBody.extend({ message: z.string().trim().max(1000).default('') }) }),
  async (req, res) => {
    const request = await qr.requestWithCode(req.userId, req.valid.body.code, req.valid.body.message);
    const [data] = await serializeInvitations([request.toObject()]);
    sendCreated(res, { message: 'Join request sent to the team leader', data });
  },
);
