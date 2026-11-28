import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { CONFIRMATION_DECISION, ProjectCompletion } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { idParams, validate } from '../../utils/validation.js';
import * as service from './completions.service.js';

const router = Router();
router.use(authenticate, requireVerified);

router.get('/', async (req, res) => {
  sendSuccess(res, { data: await service.listForUser(req.userId) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  const record = await ProjectCompletion.findById(req.valid.params.id).lean();
  if (!record) throw ApiError.notFound('Completion request not found');
  sendSuccess(res, { data: await service.serializeCompletion(record, req.userId) });
});

router.post(
  '/:id/respond',
  validate({
    params: idParams,
    body: z
      .object({
        decision: z.enum(Object.values(CONFIRMATION_DECISION)),
        comment: z.string().trim().max(500).optional(),
      })
      .refine((d) => d.decision !== 'DISPUTED' || (d.comment && d.comment.length >= 5), {
        path: ['comment'],
        message: 'Please explain why you are disputing (at least 5 characters)',
      }),
  }),
  async (req, res) => {
    const record = await service.respondToCompletion(req.userId, req.valid.params.id, req.valid.body);
    sendSuccess(res, { data: await service.serializeCompletion(record, req.userId) });
  },
);

router.post('/:id/withdraw', validate({ params: idParams }), async (req, res) => {
  const record = await service.withdrawCompletion(req.userId, req.valid.params.id);
  sendSuccess(res, { data: await service.serializeCompletion(record, req.userId) });
});

export default router;
