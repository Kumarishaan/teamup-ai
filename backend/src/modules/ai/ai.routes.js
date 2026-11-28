import { Router } from 'express';
import { z } from 'zod';
import { integrations } from '../../config/env.js';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { aiLimiter, writeLimiter } from '../../middleware/rateLimit.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { csvList, objectId, validate } from '../../utils/validation.js';
import { sendInvitation } from '../invitations/invitations.service.js';
import { rankCandidates, rankingConfig } from '../ranking/ranking.service.js';
import { runAssistant } from './ai.agent.js';

const router = Router();
router.use(authenticate, requireVerified);

router.get('/status', (_req, res) => {
  sendSuccess(res, {
    data: {
      geminiConfigured: integrations.geminiConfigured(),
      mode: integrations.geminiConfigured() ? 'AGENT' : 'FALLBACK',
      ranking: rankingConfig(),
    },
  });
});

router.post(
  '/assist',
  aiLimiter,
  validate({
    body: z.object({
      goal: z.string().trim().min(3, 'Describe what you need').max(1000),
      teamId: objectId.optional(),
      history: z
        .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) }))
        .max(10)
        .default([]),
    }),
  }),
  async (req, res) => {
    const data = await runAssistant({ userId: req.userId, ...req.valid.body });
    sendSuccess(res, { data });
  },
);

/** Deterministic ranking endpoint (also used directly by the UI). */
router.get(
  '/rank',
  validate({
    query: z.object({
      technologies: csvList,
      teamId: objectId.optional(),
      limit: z.coerce.number().int().min(1).max(25).default(10),
    }),
  }),
  async (req, res) => {
    const q = req.valid.query;
    sendSuccess(res, { data: await rankCandidates({ ...q, viewerId: req.userId }) });
  },
);

/**
 * Explicit human approval. The AI never calls this; the user's client does,
 * with the (possibly edited) drafts the user selected. Each invitation goes
 * through the same server-side validation as a manual invitation.
 */
router.post(
  '/approve',
  writeLimiter,
  validate({
    body: z.object({
      teamId: objectId,
      invitations: z
        .array(
          z.object({
            candidateId: objectId,
            role: z.string().trim().min(1).max(60),
            message: z.string().trim().min(1).max(1000),
          }),
        )
        .min(1)
        .max(8),
    }),
  }),
  async (req, res) => {
    const { teamId, invitations } = req.valid.body;
    const results = [];
    for (const inv of invitations) {
      try {
        const created = await sendInvitation(req.userId, {
          teamId,
          receiverId: inv.candidateId,
          message: inv.message,
          proposedRole: inv.role,
          source: 'AI_ASSISTANT',
        });
        results.push({ candidateId: inv.candidateId, status: 'SENT', invitationId: String(created._id) });
      } catch (err) {
        results.push({
          candidateId: inv.candidateId,
          status: 'FAILED',
          code: err.code || 'ERROR',
          error: err.statusCode && err.statusCode < 500 ? err.message : 'Could not send invitation',
        });
      }
    }
    const sent = results.filter((r) => r.status === 'SENT').length;
    sendSuccess(res, {
      message: `${sent} of ${results.length} invitation(s) sent`,
      data: { sent, failed: results.length - sent, results },
    });
  },
);

export default router;
