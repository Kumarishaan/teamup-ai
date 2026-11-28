import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { AVAILABILITY, COMMITMENT } from '../../models/index.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { serializeSelf } from '../../utils/serializers.js';
import { csvList, httpUrl, idParams, pageMeta, pagination, validate } from '../../utils/validation.js';
import { getSelf } from '../auth/auth.service.js';
import * as service from './users.service.js';

// ─── Own profile (/profile) ──────────────────────────────────────────────
export const profileRouter = Router();
profileRouter.use(authenticate);

const tag = z.string().trim().min(1).max(40);
const profileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(80),
    profileImage: z.union([httpUrl, z.literal('')]),
    college: z.string().trim().min(2).max(120),
    bio: z.string().trim().max(600),
    skills: z.array(tag).max(30),
    interests: z.array(tag).max(20),
    availability: z.object({
      status: z.enum(AVAILABILITY),
      commitment: z.enum(COMMITMENT).default('FLEXIBLE'),
      hoursPerWeek: z.coerce.number().int().min(0).max(80).optional(),
    }),
    portfolioLinks: z.array(z.object({ label: z.string().trim().min(1).max(40), url: httpUrl })).max(6),
  })
  .partial();

profileRouter.put('/', validate({ body: profileSchema }), async (req, res) => {
  await service.updateOwnProfile(req.userId, req.valid.body);
  const { user, profile } = await getSelf(req.userId);
  sendSuccess(res, { message: 'Profile saved', data: serializeSelf(user, profile) });
});

// ─── Student discovery (/users) ──────────────────────────────────────────
export const usersRouter = Router();
usersRouter.use(authenticate, requireVerified);

usersRouter.get(
  '/',
  validate({
    query: z.object({
      ...pagination,
      q: z.string().trim().max(80).optional(),
      skills: csvList,
      technologies: csvList,
      interests: csvList,
      college: z.string().trim().max(120).optional(),
      availability: z.enum(AVAILABILITY).optional(),
    }),
  }),
  async (req, res) => {
    const q = req.valid.query;
    const { items, total } = await service.searchStudents(req.userId, q);
    sendSuccess(res, { data: items, meta: pageMeta(q.page, q.limit, total) });
  },
);

usersRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  sendSuccess(res, { data: await service.getStudentProfile(req.userId, req.valid.params.id) });
});

// ─── Dashboard (/dashboard) ──────────────────────────────────────────────
export const dashboardRouter = Router();
dashboardRouter.use(authenticate);
dashboardRouter.get('/summary', async (req, res) => {
  sendSuccess(res, { data: await service.dashboardSummary(req.userId) });
});
