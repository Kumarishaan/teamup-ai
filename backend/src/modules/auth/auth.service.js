import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { canonicalGitHubUrl, parseGitHubProfileUrl } from '../../utils/github.js';
import { DeviceToken, Session, StudentProfile, User } from '../../models/index.js';

// Used to equalise timing when an email does not exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', env.auth.bcryptRounds);

function parseDurationMs(value) {
  const match = /^(\d+)\s*([smhd])?$/.exec(String(value).trim());
  if (!match) return 7 * 24 * 3600 * 1000;
  const n = Number(match[1]);
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] || 's'];
  return n * unit;
}

export const SESSION_TTL_MS = parseDurationMs(env.auth.jwtExpiresIn);

async function createSession(user, { platform, userAgent }) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await Session.create({
    user: user._id,
    jti,
    platform,
    userAgent: userAgent?.slice(0, 300),
    expiresAt,
  });
  const token = jwt.sign({ sub: String(user._id), jti }, env.auth.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: Math.floor(SESSION_TTL_MS / 1000),
  });
  return { token, session, expiresAt };
}

export async function register(input, context) {
  const username = parseGitHubProfileUrl(input.githubUrl);
  if (!username) {
    throw ApiError.validation('Validation failed', [
      { field: 'githubUrl', message: 'Enter a GitHub profile URL like https://github.com/your-username' },
    ]);
  }

  const exists = await User.exists({ email: input.email });
  if (exists) throw ApiError.conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(input.password, env.auth.bcryptRounds);
  let user;
  try {
    user = await User.create({
      email: input.email,
      passwordHash,
      github: { submittedUrl: canonicalGitHubUrl(username), submittedUsername: username },
    });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict('An account with this email already exists');
    throw err;
  }

  try {
    await StudentProfile.create({ user: user._id, fullName: input.fullName, college: input.college });
  } catch (err) {
    await User.deleteOne({ _id: user._id }); // keep user/profile consistent
    throw err;
  }

  const session = await createSession(user, context);
  return { user, ...session };
}

export async function login({ email, password }, context) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  if (user.status === 'SUSPENDED') throw ApiError.forbidden('This account is suspended');

  user.lastLoginAt = new Date();
  await user.save();
  const session = await createSession(user, context);
  return { user, ...session };
}

/** Revoke the current session and disassociate push tokens registered by it. */
export async function logout(sessionId) {
  await Session.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await DeviceToken.deleteMany({ session: sessionId });
}

export async function getSelf(userId) {
  const [user, profile] = await Promise.all([
    User.findById(userId).lean(),
    StudentProfile.findOne({ user: userId }).lean(),
  ]);
  if (!user) throw ApiError.notFound('User not found');
  return { user, profile };
}
