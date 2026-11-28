import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { JoinToken, RECRUITMENT_STATUS, ROSTER_MUTABLE_STATES, Team } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { requestToJoin } from '../invitations/invitations.service.js';
import { assertLeader, getTeamDetails, getTeamOrThrow } from '../teams/teams.service.js';

// 32 unambiguous characters (no 0/O/1/I) → 5 bits each; 12 chars = 60 bits of entropy.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 12;
export const DEFAULT_TTL_HOURS = 72;

export function generateCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) code += ALPHABET[bytes[i] & 31]; // 256 % 32 === 0 → unbiased
  return code;
}

/** Accept "ABCD-EFGH-JKLM", lowercase, or a full join URL; return canonical code or null. */
export function normalizeCode(input) {
  if (typeof input !== 'string' || input.length > 300) return null;
  let raw = input.trim();
  const fromUrl = raw.match(/\/join\/([A-Za-z0-9-]+)\/?(?:[?#].*)?$/);
  if (fromUrl) raw = fromUrl[1];
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== CODE_LENGTH || ![...code].every((c) => ALPHABET.includes(c))) return null;
  return code;
}

const hash = (code) => crypto.createHash('sha256').update(code).digest('hex');
export const formatCode = (code) => code.match(/.{1,4}/g).join('-');
export const joinUrl = (code) => `${env.frontendUrl}/join/${formatCode(code)}`;

async function present(token, code) {
  const url = joinUrl(code);
  return {
    code: formatCode(code),
    joinUrl: url,
    qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M' }),
    expiresAt: token.expiresAt,
    createdAt: token.createdAt,
    useCount: token.useCount,
  };
}

/** Create a new code for the team, revoking any previous active code. */
export async function regenerate(userId, teamId, ttlHours = DEFAULT_TTL_HOURS) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  if (!ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) {
    throw ApiError.conflict('QR invitations are only available for active teams');
  }
  await JoinToken.updateMany({ team: team._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  const code = generateCode();
  const token = await JoinToken.create({
    team: team._id,
    tokenHash: hash(code),
    code,
    createdBy: userId,
    expiresAt: new Date(Date.now() + ttlHours * 3600_000),
  });
  return present(token, code);
}

export async function getActive(userId, teamId) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  const token = await JoinToken.findOne({ team: team._id, revokedAt: null, expiresAt: { $gt: new Date() } })
    .select('+code')
    .sort({ createdAt: -1 });
  if (!token) return null;
  return present(token, token.code);
}

export async function revoke(userId, teamId) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  const { modifiedCount } = await JoinToken.updateMany({ team: team._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return modifiedCount;
}

async function validToken(input) {
  const code = normalizeCode(input);
  if (!code) throw new ApiError(400, 'INVALID_CODE', 'This invite code is not valid');
  const token = await JoinToken.findOne({ tokenHash: hash(code) }).lean();
  if (!token) throw new ApiError(404, 'INVALID_CODE', 'This invite code is not valid');
  if (token.revokedAt) throw new ApiError(410, 'CODE_REVOKED', 'This invite code was revoked by the team leader');
  if (token.expiresAt <= new Date()) throw new ApiError(410, 'CODE_EXPIRED', 'This invite code has expired');
  return token;
}

/** Validate a scanned/typed code and show the team before the user confirms. */
export async function resolve(userId, input) {
  const token = await validToken(input);
  const team = await getTeamDetails(token.team, userId);
  return { team, codeExpiresAt: token.expiresAt };
}

/** Submit a join request via a code. Leader approval is still required. */
export async function requestWithCode(userId, input, message) {
  const token = await validToken(input);
  const team = await Team.findById(token.team).select('recruitmentStatus').lean();
  if (!team) throw ApiError.notFound('Team not found');
  if (team.recruitmentStatus !== RECRUITMENT_STATUS.OPEN) {
    throw new ApiError(409, 'RECRUITMENT_CLOSED', 'This team is not recruiting right now');
  }
  const request = await requestToJoin(userId, { teamId: token.team, message, source: 'QR_CODE' });
  await JoinToken.updateOne({ _id: token._id }, { $inc: { useCount: 1 } });
  return request;
}
