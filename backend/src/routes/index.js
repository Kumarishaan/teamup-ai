import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from '../modules/auth/auth.routes.js';
import githubRoutes from '../modules/github/github.routes.js';
import teamRoutes from '../modules/teams/teams.routes.js';
import invitationRoutes from '../modules/invitations/invitations.routes.js';
import completionRoutes from '../modules/completions/completions.routes.js';
import aiRoutes from '../modules/ai/ai.routes.js';
import { dashboardRouter, profileRouter, usersRouter } from '../modules/users/users.routes.js';
import { devicesRouter, notificationsRouter } from '../modules/notifications/notifications.routes.js';
import { joinCodesRouter, teamJoinCodeRouter } from '../modules/qr/qr.routes.js';

/** API v1 router — one sub-router per business module. */
const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/github', githubRoutes);
router.use('/profile', profileRouter);
router.use('/dashboard', dashboardRouter);
router.use('/users', usersRouter);
router.use('/teams/:id/join-code', teamJoinCodeRouter);
router.use('/teams', teamRoutes);
router.use('/invitations', invitationRoutes);
router.use('/completions', completionRoutes);
router.use('/notifications', notificationsRouter);
router.use('/devices', devicesRouter);
router.use('/join-codes', joinCodesRouter);
router.use('/ai', aiRoutes);

export default router;
