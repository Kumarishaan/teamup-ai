import mongoose from 'mongoose';
import {
  GitHubAnalytics,
  GITHUB_VERIFICATION,
  StudentProfile,
  Team,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { summarizeAnalytics } from '../../utils/serializers.js';
import { normalizeTechnologies, technologyLabel, TECHNOLOGY_KEYS } from '../../utils/technologies.js';
import { completedCountsFor, completedHistoryFor } from '../completions/completions.service.js';
import { rankCandidates, recommendTeam } from '../ranking/ranking.service.js';
import { searchStudents } from '../users/users.service.js';

/**
 * Whitelisted, read-only application tools exposed to the LLM.
 * - Every executor runs as the authenticated user (ctx.userId) — the model can
 *   never choose whose data it acts as.
 * - Outputs are compact (bounded lists, truncated free text) and contain no
 *   emails, tokens or secrets.
 * - No tool writes to the database. draftInvitation only stores a draft in
 *   memory for the user to review; sending requires the approval endpoint.
 */

const MAX_TEXT = 200;
const clip = (s, n = MAX_TEXT) => (typeof s === 'string' ? s.slice(0, n) : s);
const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v);
const techEnum = { type: 'array', items: { type: 'string', enum: TECHNOLOGY_KEYS } };

export const TOOL_DECLARATIONS = [
  {
    name: 'getCurrentUser',
    description: 'Get the signed-in student (name, college, declared skills, GitHub technology summary).',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'getUserTeams',
    description: 'List teams the signed-in student leads or belongs to, with required skills, roles and open positions.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'getTeamDetails',
    description: 'Get details for one team by id.',
    parameters: { type: 'object', properties: { teamId: { type: 'string' } }, required: ['teamId'] },
  },
  {
    name: 'searchUsers',
    description: 'Search GitHub-verified students by name/skill text and/or GitHub-detected technologies. Not ranked.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        technologies: techEnum,
        college: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 10 },
      },
    },
  },
  {
    name: 'getGitHubAnalytics',
    description: 'Get cached GitHub technology-wise repository counts for a verified student.',
    parameters: { type: 'object', properties: { userId: { type: 'string' } }, required: ['userId'] },
  },
  {
    name: 'getProjectCompletionStats',
    description: 'Get peer-confirmed completed platform project count and history for a student.',
    parameters: { type: 'object', properties: { userId: { type: 'string' } }, required: ['userId'] },
  },
  {
    name: 'rankCandidates',
    description:
      'Deterministically rank eligible candidates for the given technologies. Scores come from this tool only (60% relevant GitHub repos, 40% peer-confirmed platform projects).',
    parameters: {
      type: 'object',
      properties: {
        technologies: techEnum,
        teamId: { type: 'string', description: 'Optional team to exclude existing members and respect capacity' },
        limit: { type: 'integer', minimum: 1, maximum: 10 },
      },
      required: ['technologies'],
    },
  },
  {
    name: 'recommendTeam',
    description:
      'Recommend different candidates for several roles (each with technologies and a count). Uses the deterministic ranking.',
    parameters: {
      type: 'object',
      properties: {
        teamId: { type: 'string' },
        roles: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string' },
              technologies: techEnum,
              count: { type: 'integer', minimum: 1, maximum: 5 },
            },
            required: ['role', 'technologies'],
          },
        },
      },
      required: ['roles'],
    },
  },
  {
    name: 'draftInvitation',
    description:
      'Save a personalised invitation DRAFT for a candidate returned by rankCandidates/recommendTeam. Does not send anything; the user reviews and approves.',
    parameters: {
      type: 'object',
      properties: {
        candidateId: { type: 'string' },
        role: { type: 'string' },
        message: { type: 'string', description: 'Friendly 2–4 sentence intro (max 600 characters).' },
      },
      required: ['candidateId', 'role', 'message'],
    },
  },
];

function compactCandidate(c) {
  return {
    candidateId: c.candidateId,
    name: c.candidateName,
    recommendedRole: c.recommendedRole,
    relevantGitHubRepos: c.relevantRepoCount,
    githubEvidence: c.githubEvidenceStatus,
    completedPlatformProjects: c.platformProjectCount,
    githubScore: c.githubScore,
    platformScore: c.platformScore,
    finalScore: c.finalScore,
    repos: c.supportingRepositories.slice(0, 3).map((r) => r.name),
  };
}

async function teamBrief(team, viewerId) {
  return {
    teamId: String(team._id),
    name: clip(team.name, 80),
    type: team.type,
    eventName: clip(team.eventName, 120),
    description: clip(team.description),
    isLeader: String(team.leader) === String(viewerId),
    requiredSkills: team.requiredSkills,
    requiredRoles: team.requiredRoles,
    memberRoles: team.members.map((m) => m.role),
    memberCount: team.memberCount,
    maxSize: team.maxSize,
    openPositions: Math.max(0, team.maxSize - team.memberCount),
    lifecycleStatus: team.lifecycleStatus,
    recruitmentStatus: team.recruitmentStatus,
  };
}

/** Build executors bound to one request's context. `ctx` collects side outputs. */
export function createToolExecutors(ctx) {
  const userId = ctx.userId;
  const rememberCandidates = (list) => {
    for (const c of list) ctx.candidatePool.set(c.candidateId, c);
  };

  return {
    async getCurrentUser() {
      const [profile, analytics] = await Promise.all([
        StudentProfile.findOne({ user: userId }).lean(),
        GitHubAnalytics.findOne({ user: userId }).lean(),
      ]);
      return {
        userId,
        name: profile?.fullName,
        college: profile?.college,
        declaredSkills: profile?.skills ?? [],
        github: analytics ? summarizeAnalytics(analytics).technologies.slice(0, 10) : [],
      };
    },

    async getUserTeams() {
      const teams = await Team.find({ 'members.user': userId, lifecycleStatus: { $ne: 'CANCELLED' } })
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();
      return { teams: await Promise.all(teams.map((t) => teamBrief(t, userId))) };
    },

    async getTeamDetails({ teamId }) {
      if (!isId(teamId)) return { error: 'Invalid teamId' };
      const team = await Team.findById(teamId).lean();
      if (!team) return { error: 'Team not found' };
      return teamBrief(team, userId);
    },

    async searchUsers({ query, technologies, college, limit }) {
      const { items, total } = await searchStudents(userId, {
        q: clip(query, 80),
        technologies: normalizeTechnologies(technologies ?? []),
        college: clip(college, 120),
        skills: [],
        interests: [],
        page: 1,
        limit: Math.min(Number(limit) || 5, 10),
      });
      return {
        total,
        students: items.map((s) => ({
          userId: s.id,
          name: s.fullName,
          college: s.college,
          availability: s.availability?.status,
          githubTechnologies: (s.githubSummary?.technologies ?? []).slice(0, 6).map((t) => `${t.label}:${t.count}`),
          completedPlatformProjects: s.completedProjectsCount,
        })),
      };
    },

    async getGitHubAnalytics({ userId: target }) {
      if (!isId(target)) return { error: 'Invalid userId' };
      const user = await User.findById(target).select('github').lean();
      if (user?.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED) return { error: 'User is not GitHub-verified' };
      const a = await GitHubAnalytics.findOne({ user: target }).lean();
      return a ? summarizeAnalytics(a) : { scanStatus: 'NEVER', technologies: [] };
    },

    async getProjectCompletionStats({ userId: target }) {
      if (!isId(target)) return { error: 'Invalid userId' };
      const [counts, history] = await Promise.all([completedCountsFor([target]), completedHistoryFor(target)]);
      return {
        completedPlatformProjects: counts.get(String(target)) ?? 0,
        label: 'peer-confirmed',
        recent: history.slice(0, 5).map((h) => ({ team: clip(h.teamName, 80), completedAt: h.completedAt })),
      };
    },

    async rankCandidates({ technologies, teamId, limit }) {
      const result = await rankCandidates({
        technologies: technologies ?? [],
        viewerId: userId,
        teamId: isId(teamId) ? teamId : ctx.teamId,
        limit: Math.min(Number(limit) || 5, 10),
      });
      const role = `${result.technologyLabels.join(' + ')} Developer`;
      const candidates = result.candidates.map((c) => ({ ...c, recommendedRole: role }));
      rememberCandidates(candidates);
      ctx.recommendations = [{ role, technologies: result.technologies, technologyLabels: result.technologyLabels, picks: candidates.slice(0, Math.min(Number(limit) || 3, 10)), alternates: [] }];
      ctx.warnings.push(...result.warnings);
      return {
        technologies: result.technologyLabels,
        totalEligible: result.totalEligible,
        weights: result.weights,
        candidates: candidates.map(compactCandidate),
      };
    },

    async recommendTeam({ teamId, roles }) {
      if (!Array.isArray(roles) || !roles.length) return { error: 'roles is required' };
      const result = await recommendTeam({
        roles: roles.slice(0, 6).map((r) => ({ role: clip(String(r.role || 'Teammate'), 60), technologies: r.technologies ?? [], count: r.count })),
        viewerId: userId,
        teamId: isId(teamId) ? teamId : ctx.teamId,
      });
      for (const r of result.roles) rememberCandidates([...r.picks, ...r.alternates]);
      ctx.recommendations = result.roles;
      ctx.warnings.push(...result.warnings);
      return {
        team: result.team,
        roles: result.roles.map((r) => ({
          role: r.role,
          technologies: r.technologyLabels ?? [],
          picks: r.picks.map(compactCandidate),
          alternates: r.alternates.map(compactCandidate),
          note: r.note,
        })),
        warnings: result.warnings,
      };
    },

    async draftInvitation({ candidateId, role, message }) {
      const candidate = ctx.candidatePool.get(String(candidateId));
      if (!candidate) {
        return { error: 'candidateId must come from rankCandidates or recommendTeam results in this conversation' };
      }
      const text = String(message ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
      ctx.drafts.set(candidate.candidateId, {
        candidateId: candidate.candidateId,
        candidateName: candidate.candidateName,
        role: clip(String(role || candidate.recommendedRole || 'Teammate'), 60),
        message: text || null,
        generatedBy: text ? 'AI' : 'TEMPLATE',
      });
      return { saved: true, candidateId: candidate.candidateId, note: 'Draft saved for user review. Nothing was sent.' };
    },
  };
}

export async function executeTool(executors, name, args) {
  const fn = executors[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  try {
    return await fn(args && typeof args === 'object' ? args : {});
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
}

export function templateDraft({ candidateName, role, teamName, technologies, senderName }) {
  const first = String(candidateName || '').split(' ')[0] || 'there';
  const techText = technologies?.length ? ` Your work with ${technologies.map(technologyLabel).join(' and ')} stood out` : '';
  return `Hi ${first}, I'm ${senderName || 'building a team'} and I'm putting together ${teamName ? `"${teamName}"` : 'a team'}.${techText}, and I think you'd be a great fit as our ${role}. Would you like to join us?`;
}
