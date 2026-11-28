import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import {
  GitHubAnalytics,
  GITHUB_VERIFICATION,
  Invitation,
  INVITATION_STATUS,
  ROSTER_MUTABLE_STATES,
  StudentProfile,
  Team,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { normalizeTechnologies, technologyLabel } from '../../utils/technologies.js';
import { completedCountsFor } from '../completions/completions.service.js';
import { scoreCandidates } from './ranking.score.js';

const oid = (v) => new mongoose.Types.ObjectId(String(v));

export function rankingConfig() {
  return { ...env.ranking };
}

async function loadTeamContext(teamId, viewerId) {
  if (!teamId) return null;
  const team = await Team.findById(teamId).lean();
  if (!team) throw ApiError.notFound('Team not found');
  if (String(team.leader) !== String(viewerId) && !team.members.some((m) => String(m.user) === String(viewerId))) {
    throw ApiError.forbidden('You can only rank candidates for teams you belong to');
  }
  return team;
}

/**
 * Load eligible candidates. Filters (never scored): GitHub-verified, onboarded,
 * not the viewer, not already on the team, available (not UNAVAILABLE), and
 * at least one requested technology in GitHub evidence OR declared skills.
 */
async function loadCandidates({ technologies, viewerId, team, excludeUserIds = [], includeUnavailable = false }) {
  const exclude = [viewerId, ...excludeUserIds, ...(team ? team.members.map((m) => m.user) : [])].map(oid);

  const [byGithub, bySkills] = await Promise.all([
    GitHubAnalytics.find({ technologies: { $in: technologies } }).distinct('user'),
    StudentProfile.find({ skills: { $in: technologies } }).distinct('user'),
  ]);
  const skillMatched = [...byGithub, ...bySkills].map(String);
  if (!skillMatched.length) return [];

  const profileFilter = {
    user: { $in: [...new Set(skillMatched)].map(oid), $nin: exclude },
    onboardingCompleted: true,
  };
  if (!includeUnavailable) profileFilter['availability.status'] = { $ne: 'UNAVAILABLE' };

  const profiles = await StudentProfile.find(profileFilter).select('user fullName profileImage availability skills').lean();
  const ids = profiles.map((p) => p.user);
  const [users, analytics, counts] = await Promise.all([
    User.find({ _id: { $in: ids }, 'github.verificationStatus': GITHUB_VERIFICATION.VERIFIED })
      .select('github isSynthetic')
      .lean(),
    GitHubAnalytics.find({ user: { $in: ids } }).select('user scanStatus repositories.name repositories.url repositories.eligible repositories.technologies dataSource').lean(),
    completedCountsFor(ids),
  ]);
  const userBy = new Map(users.map((u) => [String(u._id), u]));
  const analyticsBy = new Map(analytics.map((a) => [String(a.user), a]));

  return profiles
    .filter((p) => userBy.has(String(p.user)))
    .map((p) => {
      const u = userBy.get(String(p.user));
      return {
        id: String(p.user),
        fullName: p.fullName,
        profileImage: p.profileImage || u.github?.avatarUrl || null,
        githubUsername: u.github?.username ?? null,
        isSynthetic: u.isSynthetic,
        availability: p.availability?.status,
        declaredSkills: p.skills,
        analytics: analyticsBy.get(String(p.user)) ?? null,
        platformProjectCount: counts.get(String(p.user)) ?? 0,
      };
    });
}

/**
 * Rank candidates for one or more requested technologies.
 * Returns the full ranked list (truncated to `limit`) plus context.
 */
export async function rankCandidates({ technologies, viewerId, teamId, limit = 10, excludeUserIds = [] }) {
  const techs = normalizeTechnologies(technologies);
  if (!techs.length) {
    throw ApiError.validation('Validation failed', [
      { field: 'technologies', message: 'Provide at least one supported technology' },
    ]);
  }
  const team = await loadTeamContext(teamId, viewerId);
  const warnings = [];
  if (team && !ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) warnings.push('This team is not accepting members.');
  if (team && team.memberCount >= team.maxSize) warnings.push('This team is already full.');

  const candidates = await loadCandidates({ technologies: techs, viewerId, team, excludeUserIds });
  const { candidates: ranked, weights } = scoreCandidates(candidates, techs, rankingConfig());

  if (team) {
    const pending = await Invitation.find({
      team: team._id,
      status: INVITATION_STATUS.PENDING,
      applicant: { $in: ranked.map((r) => oid(r.candidateId)) },
    })
      .select('applicant')
      .lean();
    const pendingSet = new Set(pending.map((p) => String(p.applicant)));
    for (const r of ranked) r.hasPendingInvitation = pendingSet.has(r.candidateId);
  }

  return {
    technologies: techs,
    technologyLabels: techs.map(technologyLabel),
    team: team ? { id: String(team._id), name: team.name, openPositions: Math.max(0, team.maxSize - team.memberCount) } : null,
    weights,
    config: rankingConfig(),
    totalEligible: ranked.length,
    candidates: ranked.slice(0, Math.min(limit, 25)),
    warnings,
  };
}

/**
 * Recommend different students for different roles. Roles are filled in order;
 * a student is assigned to at most one role. Respects the team's open positions.
 */
export async function recommendTeam({ roles, viewerId, teamId }) {
  const team = await loadTeamContext(teamId, viewerId);
  const openPositions = team ? Math.max(0, team.maxSize - team.memberCount) : Infinity;
  const assigned = new Set();
  const result = [];
  let remaining = openPositions;
  const warnings = [];

  for (const role of roles.slice(0, 6)) {
    const techs = normalizeTechnologies(role.technologies);
    const count = Math.max(1, Math.min(Number(role.count) || 1, 5));
    if (!techs.length) {
      result.push({ role: role.role, technologies: [], picks: [], alternates: [], note: 'No supported technologies for this role' });
      continue;
    }
    const ranking = await rankCandidates({
      technologies: techs,
      viewerId,
      teamId,
      limit: 25,
      excludeUserIds: [...assigned],
    });
    const want = Math.min(count, remaining);
    const picks = ranking.candidates.slice(0, want);
    picks.forEach((p) => assigned.add(p.candidateId));
    remaining -= picks.length;
    if (picks.length < count) {
      warnings.push(
        want < count
          ? `Only ${want} open position(s) left for "${role.role}".`
          : `Only ${picks.length} eligible candidate(s) found for "${role.role}".`,
      );
    }
    result.push({
      role: role.role,
      technologies: techs,
      technologyLabels: techs.map(technologyLabel),
      requested: count,
      picks: picks.map((p) => ({ ...p, recommendedRole: role.role })),
      alternates: ranking.candidates.slice(want, want + 2).map((p) => ({ ...p, recommendedRole: role.role })),
      weights: ranking.weights,
    });
  }
  return {
    team: team ? { id: String(team._id), name: team.name, openPositions } : null,
    roles: result,
    warnings: [...new Set(warnings)],
  };
}
