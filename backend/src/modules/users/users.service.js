import mongoose from 'mongoose';
import {
  GitHubAnalytics,
  GITHUB_VERIFICATION,
  Invitation,
  INVITATION_STATUS,
  LIFECYCLE,
  Notification,
  ProjectCompletion,
  COMPLETION_STATUS,
  StudentProfile,
  Team,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { serializeAnalytics, serializePublicStudent, summarizeAnalytics } from '../../utils/serializers.js';
import { normalizeSkillTags, normalizeTechnologies } from '../../utils/technologies.js';
import { escapeRegex } from '../../utils/validation.js';
import { completedHistoryFor } from '../completions/completions.service.js';

const oid = (v) => new mongoose.Types.ObjectId(String(v));

/** Onboarding is complete once the essentials needed for matching are present. */
function isOnboardingComplete(p) {
  return Boolean(p.fullName && p.college && p.skills?.length && p.availability?.status);
}

export async function updateOwnProfile(userId, data) {
  const profile = await StudentProfile.findOne({ user: userId });
  if (!profile) throw ApiError.notFound('Profile not found');
  // Only whitelisted fields (validated by the route schema) are applied;
  // completedProjectsCount and verification fields are never user-writable.
  for (const key of ['fullName', 'college', 'bio', 'availability', 'portfolioLinks']) {
    if (data[key] !== undefined) profile[key] = data[key];
  }
  if (data.profileImage !== undefined) profile.profileImage = data.profileImage || undefined;
  if (data.skills) profile.skills = normalizeSkillTags(data.skills);
  if (data.interests) profile.interests = normalizeSkillTags(data.interests);
  profile.onboardingCompleted = isOnboardingComplete(profile);
  await profile.save();
  return profile.toObject();
}

/**
 * Search GitHub-verified, onboarded students (excluding the viewer) with one
 * aggregation: profile filters → user join (verification) → analytics join.
 */
export async function searchStudents(viewerId, f) {
  const match = { user: { $ne: oid(viewerId) }, onboardingCompleted: true };
  const skills = normalizeSkillTags(f.skills);
  if (skills.length) match.skills = { $all: skills };
  const interests = normalizeSkillTags(f.interests);
  if (interests.length) match.interests = { $all: interests };
  if (f.college) match.college = new RegExp(escapeRegex(f.college), 'i');
  if (f.availability) match['availability.status'] = f.availability;

  const techs = normalizeTechnologies(f.technologies);
  const restrictUserIds = [];
  if (techs.length) {
    const ids = await GitHubAnalytics.find({ technologies: { $all: techs } }).distinct('user');
    restrictUserIds.push(ids);
  }
  if (f.q) {
    const re = new RegExp(escapeRegex(f.q), 'i');
    const byGithub = await User.find({
      'github.username': re,
      'github.verificationStatus': GITHUB_VERIFICATION.VERIFIED,
    }).distinct('_id');
    const qSkill = normalizeSkillTags([f.q]);
    const qTech = normalizeTechnologies([f.q]);
    const byTech = qTech.length ? await GitHubAnalytics.find({ technologies: qTech[0] }).distinct('user') : [];
    match.$or = [
      { fullName: re },
      { user: { $in: [...byGithub, ...byTech] } },
      ...(qSkill.length ? [{ skills: qSkill[0] }] : []),
    ];
  }
  if (restrictUserIds.length) {
    match.user = { $ne: oid(viewerId), $in: restrictUserIds[0] };
  }

  const [result] = await StudentProfile.aggregate([
    { $match: match },
    { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'account' } },
    { $unwind: '$account' },
    { $match: { 'account.github.verificationStatus': GITHUB_VERIFICATION.VERIFIED } },
    { $sort: { completedProjectsCount: -1, fullName: 1, _id: 1 } },
    {
      $facet: {
        items: [
          { $skip: (f.page - 1) * f.limit },
          { $limit: f.limit },
          {
            $lookup: {
              from: 'githubanalytics',
              localField: 'user',
              foreignField: 'user',
              as: 'analytics',
              pipeline: [
                {
                  $project: {
                    scanStatus: 1, dataSource: 1, lastSyncedAt: 1, totalPublicRepos: 1, eligibleRepoCount: 1,
                    'technologyCounts.technology': 1, 'technologyCounts.count': 1,
                  },
                },
              ],
            },
          },
        ],
        total: [{ $count: 'n' }],
      },
    },
  ]);

  const items = (result?.items ?? []).map((row) =>
    serializePublicStudent(row.account, row, row.analytics?.[0] ?? null),
  );
  return { items, total: result?.total?.[0]?.n ?? 0 };
}

export async function getStudentProfile(viewerId, userId) {
  const [user, profile, analytics] = await Promise.all([
    User.findById(userId).lean(),
    StudentProfile.findOne({ user: userId }).lean(),
    GitHubAnalytics.findOne({ user: userId }).lean(),
  ]);
  if (!user || !profile || user.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED) {
    throw ApiError.notFound('Student not found');
  }
  const [history, teams] = await Promise.all([
    completedHistoryFor(userId),
    Team.find({ 'members.user': oid(userId), lifecycleStatus: { $ne: LIFECYCLE.CANCELLED } })
      .select('name type eventName lifecycleStatus leader members')
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean(),
  ]);
  return {
    ...serializePublicStudent(user, profile, analytics),
    isSelf: String(viewerId) === String(userId),
    githubAnalytics: serializeAnalytics(analytics),
    completedProjects: history,
    teams: teams.map((t) => ({
      id: String(t._id),
      name: t.name,
      type: t.type,
      eventName: t.eventName,
      lifecycleStatus: t.lifecycleStatus,
      role: t.members.find((m) => String(m.user) === String(userId))?.role ?? null,
      isLeader: String(t.leader) === String(userId),
    })),
  };
}

export async function dashboardSummary(userId) {
  const uid = oid(userId);
  const [activeTeams, ledTeams, pendingInvitations, outgoingPending, pendingConfirmations, unread, analytics, profile] =
    await Promise.all([
      Team.countDocuments({
        'members.user': uid,
        lifecycleStatus: { $in: [LIFECYCLE.RECRUITING, LIFECYCLE.IN_PROGRESS, LIFECYCLE.COMPLETION_PENDING] },
      }),
      Team.countDocuments({ leader: uid, lifecycleStatus: { $ne: LIFECYCLE.CANCELLED } }),
      Invitation.countDocuments({ receiver: uid, status: INVITATION_STATUS.PENDING }),
      Invitation.countDocuments({ sender: uid, status: INVITATION_STATUS.PENDING }),
      ProjectCompletion.countDocuments({
        status: COMPLETION_STATUS.PENDING,
        memberSnapshot: { $elemMatch: { user: uid, isLeader: false } },
        'confirmations.user': { $ne: uid },
      }),
      Notification.countDocuments({ recipient: uid, isRead: false }),
      GitHubAnalytics.findOne({ user: uid }).lean(),
      StudentProfile.findOne({ user: uid }).select('completedProjectsCount').lean(),
    ]);
  return {
    activeTeams,
    ledTeams,
    pendingInvitations,
    outgoingPending,
    pendingConfirmations,
    unreadNotifications: unread,
    completedProjects: profile?.completedProjectsCount ?? 0,
    github: analytics ? summarizeAnalytics(analytics) : null,
  };
}
