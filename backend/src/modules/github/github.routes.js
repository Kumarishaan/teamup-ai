import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireVerified } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { GitHubAnalytics, GITHUB_VERIFICATION, User } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { serializeAnalytics } from '../../utils/serializers.js';
import { idParams, validate } from '../../utils/validation.js';
import { requestManualRefresh } from './github.analysis.js';
import { callbackRedirectUrl, handleCallback, startOAuth } from './github.oauth.js';

const router = Router();

router.post(
  '/oauth/start',
  authLimiter,
  authenticate,
  validate({ body: z.object({ platform: z.enum(['web', 'native']).default('web') }) }),
  async (req, res) => {
    const data = await startOAuth(req.user, req.valid.body.platform);
    sendSuccess(res, { data });
  },
);

// GitHub redirects the browser here. Always answers with a redirect carrying
// only a result code — never tokens — and the app re-reads /auth/me for truth.
router.get('/oauth/callback', authLimiter, async (req, res) => {
  const { code, state, error } = req.query;
  let outcome;
  try {
    outcome = await handleCallback({ code, state, error });
  } catch {
    outcome = { result: 'error', platform: 'web' };
  }
  res.redirect(303, callbackRedirectUrl(outcome));
});

router.get('/analytics/me', authenticate, async (req, res) => {
  const analytics = await GitHubAnalytics.findOne({ user: req.userId }).lean();
  sendSuccess(res, { data: serializeAnalytics(analytics) });
});

router.post('/analytics/refresh', authenticate, requireVerified, async (req, res) => {
  const analytics = await requestManualRefresh(req.userId);
  sendSuccess(res, { message: 'GitHub analysis queued', data: serializeAnalytics(analytics) });
});

router.get('/analytics/:id', authenticate, requireVerified, validate({ params: idParams }), async (req, res) => {
  const user = await User.findById(req.valid.params.id).lean();
  if (!user || user.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED) {
    throw ApiError.notFound('No verified GitHub analytics for this user');
  }
  const analytics = await GitHubAnalytics.findOne({ user: user._id }).lean();
  sendSuccess(res, { data: serializeAnalytics(analytics) });
});

export default router;
