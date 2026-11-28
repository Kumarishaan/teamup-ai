import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { Session, User, GITHUB_VERIFICATION, ACCOUNT_STATUS } from '../models/index.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'TeamUpAI';

function extractToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return { token: header.slice(7).trim(), via: 'bearer' };
  const cookie = req.cookies?.[env.auth.cookieName];
  if (cookie) return { token: cookie, via: 'cookie' };
  return null;
}

async function resolveSession(req) {
  const extracted = extractToken(req);
  if (!extracted) return null;

  let payload;
  try {
    payload = jwt.verify(extracted.token, env.auth.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new ApiError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }

  // Cookie-authenticated writes must carry a custom header. Browsers cannot add
  // it cross-site without a CORS preflight, which our allowlist rejects (CSRF defence).
  if (extracted.via === 'cookie' && !SAFE_METHODS.has(req.method) && req.headers[CSRF_HEADER] !== CSRF_VALUE) {
    throw ApiError.forbidden('Missing CSRF header');
  }

  const session = await Session.findOne({ jti: payload.jti, revokedAt: null }).lean();
  if (!session || session.expiresAt < new Date() || String(session.user) !== payload.sub) {
    throw new ApiError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user || user.status === ACCOUNT_STATUS.SUSPENDED) {
    throw ApiError.unauthorized('Account is not available');
  }
  return { user, session };
}

/** Requires a valid session. Sets req.user (lean User) and req.session. */
export async function authenticate(req, _res, next) {
  const resolved = await resolveSession(req);
  if (!resolved) throw ApiError.unauthorized();
  req.user = resolved.user;
  req.userId = String(resolved.user._id);
  req.session = resolved.session;
  next();
}

/** Main team features require proven GitHub ownership (OAuth), not a submitted URL. */
export function requireVerified(req, _res, next) {
  if (req.user?.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED) {
    throw new ApiError(
      403,
      'GITHUB_VERIFICATION_REQUIRED',
      'Verify ownership of your GitHub account to use this feature.',
    );
  }
  next();
}
