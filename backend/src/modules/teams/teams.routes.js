import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { AVAILABILITY, COMMITMENT, MAX_TEAM_SIZE, MIN_TEAM_SIZE, RECRUITMENT_STATUS, TEAM_TYPE } from '../../models/index.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';
import { csvList, httpUrl, idParams, objectId, pageMeta, pagination, queryBool, validate } from '../../utils/validation.js';
import * as teams from './teams.service.js';
import * as completion from '../completions/completions.service.js';

const router = Router();
router.use(authenticate, requireVerified);

const teamFields = {
  name: z.string().trim().min(3, 'Team name must be at least 3 characters').max(80),
  type: z.enum(TEAM_TYPE),
  eventName: z.string().trim().min(2, 'Hackathon or project name is required').max(120),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  requiredSkills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  requiredRoles: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  maxSize: z.coerce.number().int().min(MIN_TEAM_SIZE).max(MAX_TEAM_SIZE),
  availabilityRequirement: z
    .object({
      status: z.enum(AVAILABILITY).default('AVAILABLE'),
      commitment: z.enum(COMMITMENT).default('FLEXIBLE'),
      note: z.string().trim().max(200).optional(),
    })
    .default({ status: 'AVAILABLE', commitment: 'FLEXIBLE' }),
  deadline: z.coerce.date({ message: 'Enter a valid deadline' }),
  externalLink: z.union([httpUrl, z.literal('')]).optional(),
};

const createSchema = z.object({ ...teamFields, leaderRole: z.string().trim().max(60).optional() });
const updateSchema = z.object(teamFields).partial().refine((d) => Object.keys(d).length > 0, 'Nothing to update');

const discoverQuery = z.object({
  ...pagination,
  q: z.string().trim().max(80).optional(),
  type: z.enum(TEAM_TYPE).optional(),
  technologies: csvList,
  recruitment: z.enum(['OPEN', 'CLOSED', 'ALL']).default('OPEN'),
  hasOpenPositions: queryBool,
  excludeJoined: queryBool,
});

router.get('/', validate({ query: discoverQuery }), async (req, res) => {
  const q = req.valid.query;
  const { items, total } = await teams.discoverTeams(req.userId, q);
  sendSuccess(res, { data: items, meta: pageMeta(q.page, q.limit, total) });
});

router.get('/mine', async (req, res) => {
  sendSuccess(res, { data: await teams.myTeams(req.userId) });
});

router.post('/', writeLimiter, validate({ body: createSchema }), async (req, res) => {
  const team = await teams.createTeam(req.userId, req.valid.body);
  sendCreated(res, { message: 'Team created', data: await teams.getTeamDetails(team._id, req.userId) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  sendSuccess(res, { data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
});

router.patch('/:id', writeLimiter, validate({ params: idParams, body: updateSchema }), async (req, res) => {
  await teams.updateTeam(req.userId, req.valid.params.id, req.valid.body);
  sendSuccess(res, { message: 'Team updated', data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
});

router.patch(
  '/:id/recruitment',
  validate({ params: idParams, body: z.object({ status: z.enum(Object.values(RECRUITMENT_STATUS)) }) }),
  async (req, res) => {
    await teams.setRecruitment(req.userId, req.valid.params.id, req.valid.body.status);
    sendSuccess(res, { data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
  },
);

router.put(
  '/:id/roles',
  validate({ params: idParams, body: z.object({ requiredRoles: z.array(z.string().trim().min(1).max(60)).max(10) }) }),
  async (req, res) => {
    await teams.updateTeam(req.userId, req.valid.params.id, { requiredRoles: req.valid.body.requiredRoles });
    sendSuccess(res, { data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
  },
);

router.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
  await teams.cancelTeam(req.userId, req.valid.params.id);
  sendSuccess(res, { message: 'Team cancelled', data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
});

router.post('/:id/leave', validate({ params: idParams }), async (req, res) => {
  await teams.leaveTeam(req.userId, req.valid.params.id);
  sendSuccess(res, { message: 'You left the team' });
});

const memberParams = z.object({ id: objectId, memberId: objectId });

router.delete('/:id/members/:memberId', validate({ params: memberParams }), async (req, res) => {
  await teams.removeMember(req.userId, req.valid.params.id, req.valid.params.memberId);
  sendSuccess(res, { message: 'Member removed', data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
});

router.patch(
  '/:id/members/:memberId/role',
  validate({ params: memberParams, body: z.object({ role: z.string().trim().min(1).max(60) }) }),
  async (req, res) => {
    await teams.assignRole(req.userId, req.valid.params.id, req.valid.params.memberId, req.valid.body.role);
    sendSuccess(res, { data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
  },
);

// ─── Project lifecycle (Phase 11) ────────────────────────────────────────
router.post('/:id/start', validate({ params: idParams }), async (req, res) => {
  await completion.startProject(req.userId, req.valid.params.id);
  sendSuccess(res, { message: 'Project started', data: await teams.getTeamDetails(req.valid.params.id, req.userId) });
});

router.post(
  '/:id/completion',
  writeLimiter,
  validate({
    params: idParams,
    body: z.object({
      description: z.string().trim().min(20, 'Describe the project in at least 20 characters').max(2000),
      repositoryUrl: httpUrl,
      demoUrl: z.union([httpUrl, z.literal('')]).optional(),
    }),
  }),
  async (req, res) => {
    const record = await completion.submitCompletion(req.userId, req.valid.params.id, req.valid.body);
    sendCreated(res, { message: 'Completion submitted for peer confirmation', data: await completion.serializeCompletion(record, req.userId) });
  },
);

router.get('/:id/completion', validate({ params: idParams }), async (req, res) => {
  sendSuccess(res, { data: await completion.getTeamCompletion(req.valid.params.id, req.userId) });
});

export default router;
