import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';
import { serializeSelf } from '../../utils/serializers.js';
import { validate } from '../../utils/validation.js';
import * as authService from './auth.service.js';

const router = Router();

const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(80),
    email,
    password,
    confirmPassword: z.string(),
    college: z.string().trim().min(2, 'College is required').max(120),
    githubUrl: z.string().trim().min(1, 'GitHub profile URL is required').max(200),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required').max(72) });

/** Native (Capacitor) clients identify themselves and receive the token in the body. */
function clientContext(req) {
  const platform = req.headers['x-client-platform'] === 'native' ? 'native' : 'web';
  return { platform, userAgent: req.headers['user-agent'] };
}

function issueSession(req, res, { token, expiresAt }, context) {
  if (context.platform === 'native') return { token, expiresAt };
  // Web: httpOnly cookie, invisible to JavaScript (XSS cannot exfiltrate it).
  res.cookie(env.auth.cookieName, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api',
    expires: expiresAt,
  });
  return { expiresAt };
}

router.post('/register', authLimiter, validate({ body: registerSchema }), async (req, res) => {
  const context = clientContext(req);
  const result = await authService.register(req.valid.body, context);
  const { profile } = await authService.getSelf(result.user._id);
  sendCreated(res, {
    message: 'Account created. Verify your GitHub account to continue.',
    data: { user: serializeSelf(result.user.toObject(), profile), session: issueSession(req, res, result, context) },
  });
});

router.post('/login', authLimiter, validate({ body: loginSchema }), async (req, res) => {
  const context = clientContext(req);
  const result = await authService.login(req.valid.body, context);
  const { profile } = await authService.getSelf(result.user._id);
  sendSuccess(res, {
    message: 'Signed in',
    data: { user: serializeSelf(result.user.toObject(), profile), session: issueSession(req, res, result, context) },
  });
});

router.post('/logout', authenticate, async (req, res) => {
  await authService.logout(req.session._id);
  res.clearCookie(env.auth.cookieName, { path: '/api' });
  sendSuccess(res, { message: 'Signed out' });
});

router.get('/me', authenticate, async (req, res) => {
  const { user, profile } = await authService.getSelf(req.userId);
  sendSuccess(res, { data: serializeSelf(user, profile) });
});

export default router;
