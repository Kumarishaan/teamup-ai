import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

function limiter({ windowMs, limit, message, perUser = false }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Tests exercise the logic, not the limiter (except where explicitly enabled).
    skip: () => env.isTest && !process.env.TEST_RATE_LIMITS,
    keyGenerator: (req) => (perUser && req.userId ? `u:${req.userId}` : ipKeyGenerator(req.ip)),
    handler: (_req, _res, next) => next(ApiError.tooManyRequests(message)),
  });
}

export const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Too many authentication attempts. Try again in a few minutes.',
});

export const aiLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 8,
  perUser: true,
  message: 'The AI assistant is busy. Please wait a moment before trying again.',
});

export const joinCodeLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  perUser: true,
  message: 'Too many invite code attempts. Try again later.',
});

export const writeLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 60,
  perUser: true,
  message: 'You are doing that too often. Please slow down.',
});
