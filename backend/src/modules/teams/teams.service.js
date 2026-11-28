import mongoose from 'mongoose';
import {
  Invitation,
  INVITATION_STATUS,
  LIFECYCLE,
  NOTIFICATION_TYPE,
  ProjectCompletion,
  RECRUITMENT_STATUS,
  ROSTER_MUTABLE_STATES,
  StudentProfile,
  Team,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { serializeMiniUser } from '../../utils/serializers.js';
import { normalizeSkillTags, normalizeTechnologies, technologyLabel } from '../../utils/technologies.js';
import { escapeRegex } from '../../utils/validation.js';
import { notifyMany } from '../notifications/notifications.service.js';

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const same = (a, b) => String(a) === String(b);

export async function getTeamOrThrow(teamId) {
  const team = await Team.findById(teamId);
  if (!team) throw ApiError.notFound('Team not found');
  return team;
}

export function assertLeader(team, userId) {
  if (!same(team.leader, userId)) throw ApiError.forbidden('Only the team leader can do this');
}

export function isMember(team, userId) {
  return team.members.some((m) => same(m.user, userId));
}

function cleanRoles(roles = []) {
  const out = [];
  for (const r of roles) {
    const role = String(r).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (role && !out.some((x) => x.toLowerCase() === role.toLowerCase())) out.push(role);
  }
  return out;
}

// ─── Serialization ───────────────────────────────────────────────────────
async function loadPeople(userIds) {
  const ids = [...new Set(userIds.map(String))];
  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('github isSynthetic').lean(),
    StudentProfile.find({ user: { $in: ids } }).select('user fullName profileImage college').lean(),
  ]);
  const profileBy = new Map(profiles.map((p) => [String(p.user), p]));
  return new Map(users.map((u) => [String(u._id), serializeMiniUser(u, profileBy.get(String(u._id)))]));
}

export function teamSummary(team, people) {
  const t = team.toObject ? team.toObject() : team;
  return {
    id: String(t._id),
    name: t.name,
    type: t.type,
    eventName: t.eventName,
    description: t.description,
    leader: people.get(String(t.leader)) ?? { id: String(t.leader) },
    members: t.members.map((m) => ({
      ...(people.get(String(m.user)) ?? { id: String(m.user) }),
      role: m.role,
      joinedAt: m.joinedAt,
      isLeader: same(m.user, t.leader),
    })),
    memberCount: t.memberCount,
    maxSize: t.maxSize,
    openPositions: Math.max(0, t.maxSize - t.memberCount),
    requiredSkills: t.requiredSkills,
    requiredSkillLabels: t.requiredSkills.map(technologyLabel),
    requiredRoles: t.requiredRoles,
    availabilityRequirement: t.availabilityRequirement,
    deadline: t.deadline,
    externalLink: t.externalLink ?? null,
    recruitmentStatus: t.recruitmentStatus,
    lifecycleStatus: t.lifecycleStatus,
    isSynthetic: Boolean(t.isSynthetic),
    startedAt: t.startedAt ?? null,
    completedAt: t.completedAt ?? null,
    createdAt: t.createdAt,
  };
}

export async function serializeTeams(teams) {
  const ids = teams.flatMap((t) => [t.leader, ...t.members.map((m) => m.user)]);
  const people = await loadPeople(ids);
  return teams.map((t) => teamSummary(t, people));
}

/** Team details plus the viewer's relationship (leader / member / pending request). */
export async function getTeamDetails(teamId, viewerId) {
  const team = await Team.findById(teamId).lean();
  if (!team) throw ApiError.notFound('Team not found');
  const [summary] = await serializeTeams([team]);
  const [pending, completion] = await Promise.all([
    Invitation.findOne({ team: team._id, applicant: viewerId, status: INVITATION_STATUS.PENDING }).lean(),
    ProjectCompletion.findOne({ team: team._id }).select('status attempt submittedAt completedAt repositoryUrl demoUrl').lean(),
  ]);
  const viewerIsLeader = same(team.leader, viewerId);
  const viewerIsMember = team.members.some((m) => same(m.user, viewerId));
  const joinBlockers = [];
  if (viewerIsMember) joinBlockers.push('ALREADY_MEMBER');
  if (team.recruitmentStatus !== RECRUITMENT_STATUS.OPEN) joinBlockers.push('RECRUITMENT_CLOSED');
  if (!ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) joinBlockers.push('TEAM_NOT_ACTIVE');
  if (team.memberCount >= team.maxSize) joinBlockers.push('TEAM_FULL');
  if (pending) joinBlockers.push('REQUEST_PENDING');
  return {
    ...summary,
    viewer: {
      isLeader: viewerIsLeader,
      isMember: viewerIsMember,
      pendingRequest: pending
        ? { id: String(pending._id), type: pending.type, status: pending.status, createdAt: pending.createdAt }
        : null,
      canRequestToJoin: joinBlockers.length === 0,
      joinBlockers,
    },
    completion: completion
      ? {
          id: String(completion._id),
          status: completion.status,
          attempt: completion.attempt,
          submittedAt: completion.submittedAt,
          completedAt: completion.completedAt ?? null,
          repositoryUrl: completion.repositoryUrl,
          demoUrl: completion.demoUrl ?? null,
        }
      : null,
  };
}

// ─── Create / update ─────────────────────────────────────────────────────
function assertFutureDeadline(deadline) {
  if (new Date(deadline).getTime() <= Date.now()) {
    throw ApiError.validation('Validation failed', [{ field: 'deadline', message: 'Deadline must be in the future' }]);
  }
}

export async function createTeam(userId, data) {
  assertFutureDeadline(data.deadline);
  const team = await Team.create({
    name: data.name,
    type: data.type,
    eventName: data.eventName,
    description: data.description,
    leader: userId,
    members: [{ user: userId, role: data.leaderRole || 'Team Lead' }],
    requiredSkills: normalizeSkillTags(data.requiredSkills),
    requiredRoles: cleanRoles(data.requiredRoles),
    maxSize: data.maxSize,
    availabilityRequirement: data.availabilityRequirement,
    deadline: data.deadline,
    externalLink: data.externalLink || undefined,
  });
  return team;
}

const EDITABLE_STATES = [LIFECYCLE.RECRUITING, LIFECYCLE.IN_PROGRESS];

export async function updateTeam(userId, teamId, data) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  if (!EDITABLE_STATES.includes(team.lifecycleStatus)) {
    throw ApiError.conflict(`A ${team.lifecycleStatus.toLowerCase().replace('_', ' ')} team cannot be edited`);
  }
  if (data.deadline) assertFutureDeadline(data.deadline);

  const $set = {};
  for (const key of ['name', 'type', 'eventName', 'description', 'deadline', 'availabilityRequirement']) {
    if (data[key] !== undefined) $set[key] = data[key];
  }
  if (data.externalLink !== undefined) $set.externalLink = data.externalLink || null;
  if (data.requiredSkills) $set.requiredSkills = normalizeSkillTags(data.requiredSkills);
  if (data.requiredRoles) $set.requiredRoles = cleanRoles(data.requiredRoles);
  if (data.maxSize !== undefined) $set.maxSize = data.maxSize;

  // Atomic guard: the new size can never drop below the current member count.
  const filter = { _id: team._id, leader: oid(userId), lifecycleStatus: { $in: EDITABLE_STATES } };
  if (data.maxSize !== undefined) filter.memberCount = { $lte: data.maxSize };
  const updated = await Team.findOneAndUpdate(filter, { $set }, { new: true, runValidators: true });
  if (!updated) throw ApiError.conflict('Maximum team size cannot be smaller than the current number of members');
  return updated;
}

export async function setRecruitment(userId, teamId, status) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  if (status === RECRUITMENT_STATUS.OPEN && !ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) {
    throw ApiError.conflict('Recruitment can only be opened for recruiting or in-progress teams');
  }
  if (status === RECRUITMENT_STATUS.OPEN && team.memberCount >= team.maxSize) {
    throw ApiError.conflict('The team is full. Increase the maximum team size first.');
  }
  team.recruitmentStatus = status;
  await team.save();
  return team;
}

export async function cancelTeam(userId, teamId) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  const updated = await Team.findOneAndUpdate(
    { _id: team._id, lifecycleStatus: { $in: EDITABLE_STATES } },
    {
      $set: {
        lifecycleStatus: LIFECYCLE.CANCELLED,
        recruitmentStatus: RECRUITMENT_STATUS.CLOSED,
        cancelledAt: new Date(),
      },
    },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('Only recruiting or in-progress teams can be cancelled');
  await Invitation.updateMany(
    { team: team._id, status: INVITATION_STATUS.PENDING },
    { $set: { status: INVITATION_STATUS.CANCELLED, respondedAt: new Date() } },
  );
  await notifyMany(
    updated.members.map((m) => m.user).filter((u) => !same(u, userId)),
    {
      type: NOTIFICATION_TYPE.TEAM_UPDATED,
      title: 'Team cancelled',
      message: `${updated.name} was cancelled by the team leader.`,
      entityType: 'Team',
      entityId: updated._id,
      link: `/app/teams/${updated._id}`,
      dedupeKey: `team:${updated._id}:cancelled`,
    },
  );
  return updated;
}

// ─── Membership (atomic) ─────────────────────────────────────────────────
/**
 * Add a member with a single conditional update: succeeds only if the user is
 * not already a member, the roster is mutable and capacity remains. MongoDB
 * applies it atomically to the document, so concurrent acceptances can never
 * exceed maxSize or create duplicates.
 */
export async function addMemberAtomic(teamId, userId, role = 'Member') {
  const updated = await Team.findOneAndUpdate(
    {
      _id: teamId,
      'members.user': { $ne: oid(userId) },
      lifecycleStatus: { $in: ROSTER_MUTABLE_STATES },
      $expr: { $lt: ['$memberCount', '$maxSize'] },
    },
    {
      $push: { members: { user: oid(userId), role: role || 'Member', joinedAt: new Date() } },
      $inc: { memberCount: 1 },
    },
    { new: true },
  );
  if (updated) {
    if (updated.memberCount >= updated.maxSize) {
      await Team.updateOne(
        { _id: updated._id, $expr: { $gte: ['$memberCount', '$maxSize'] } },
        { $set: { recruitmentStatus: RECRUITMENT_STATUS.CLOSED } },
      );
      updated.recruitmentStatus = RECRUITMENT_STATUS.CLOSED;
    }
    return updated;
  }
  const team = await Team.findById(teamId).lean();
  if (!team) throw ApiError.notFound('Team not found');
  if (team.members.some((m) => same(m.user, userId))) throw new ApiError(409, 'ALREADY_MEMBER', 'Already a member of this team');
  if (!ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) throw new ApiError(409, 'TEAM_NOT_ACTIVE', 'This team is no longer accepting members');
  throw new ApiError(409, 'TEAM_FULL', 'This team is already full');
}

async function removeMemberAtomic(teamId, userId) {
  return Team.findOneAndUpdate(
    {
      _id: teamId,
      leader: { $ne: oid(userId) },
      'members.user': oid(userId),
      lifecycleStatus: { $in: ROSTER_MUTABLE_STATES },
    },
    { $pull: { members: { user: oid(userId) } }, $inc: { memberCount: -1 } },
    { new: true },
  );
}

export async function leaveTeam(userId, teamId) {
  const team = await getTeamOrThrow(teamId);
  if (same(team.leader, userId)) throw ApiError.conflict('Team leaders cannot leave. Cancel the team instead.');
  if (!isMember(team, userId)) throw ApiError.conflict('You are not a member of this team');
  const updated = await removeMemberAtomic(team._id, userId);
  if (!updated) throw ApiError.conflict('Members cannot leave while completion is pending or after completion');
  const profile = await StudentProfile.findOne({ user: userId }).select('fullName').lean();
  await notifyMany([team.leader], {
    type: NOTIFICATION_TYPE.MEMBER_LEFT,
    title: 'A member left your team',
    message: `${profile?.fullName ?? 'A member'} left ${team.name}.`,
    entityType: 'Team',
    entityId: team._id,
    link: `/app/teams/${team._id}`,
  });
  return updated;
}

export async function removeMember(leaderId, teamId, memberId) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, leaderId);
  if (same(memberId, leaderId)) throw ApiError.badRequest('The leader cannot be removed');
  if (!isMember(team, memberId)) throw ApiError.notFound('Member not found in this team');
  const updated = await removeMemberAtomic(team._id, memberId);
  if (!updated) throw ApiError.conflict('Members cannot be removed while completion is pending or after completion');
  await notifyMany([memberId], {
    type: NOTIFICATION_TYPE.MEMBER_REMOVED,
    title: 'Removed from team',
    message: `You were removed from ${team.name}.`,
    entityType: 'Team',
    entityId: team._id,
    link: '/app/my-teams',
  });
  return updated;
}

export async function assignRole(leaderId, teamId, memberId, role) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, leaderId);
  const updated = await Team.findOneAndUpdate(
    { _id: team._id, 'members.user': oid(memberId) },
    { $set: { 'members.$.role': role } },
    { new: true },
  );
  if (!updated) throw ApiError.notFound('Member not found in this team');
  if (!same(memberId, leaderId)) {
    await notifyMany([memberId], {
      type: NOTIFICATION_TYPE.ROLE_ASSIGNED,
      title: 'New team role',
      message: `Your role in ${team.name} is now "${role}".`,
      entityType: 'Team',
      entityId: team._id,
      link: `/app/teams/${team._id}`,
    });
  }
  return updated;
}

// ─── Queries ─────────────────────────────────────────────────────────────
export async function discoverTeams(viewerId, f) {
  const filter = {
    leader: { $ne: oid(viewerId) },
    lifecycleStatus: { $in: ROSTER_MUTABLE_STATES },
  };
  if (f.recruitment !== 'ALL') filter.recruitmentStatus = f.recruitment;
  if (f.type) filter.type = f.type;
  const techs = normalizeTechnologies(f.technologies);
  if (techs.length) filter.requiredSkills = { $all: techs };
  if (f.q) {
    const re = new RegExp(escapeRegex(f.q), 'i');
    filter.$or = [{ name: re }, { eventName: re }];
  }
  if (f.hasOpenPositions) filter.$expr = { $lt: ['$memberCount', '$maxSize'] };
  if (f.excludeJoined) filter['members.user'] = { $ne: oid(viewerId) };

  const [teams, total] = await Promise.all([
    Team.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((f.page - 1) * f.limit)
      .limit(f.limit)
      .lean(),
    Team.countDocuments(filter),
  ]);
  return { items: await serializeTeams(teams), total };
}

export async function myTeams(userId) {
  const teams = await Team.find({ 'members.user': oid(userId) }).sort({ updatedAt: -1 }).lean();
  const serialized = await serializeTeams(teams);
  return {
    led: serialized.filter((t) => t.leader.id === String(userId)),
    joined: serialized.filter((t) => t.leader.id !== String(userId)),
  };
}
