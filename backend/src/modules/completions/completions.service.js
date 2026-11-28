import mongoose from 'mongoose';
import {
  COMPLETION_STATUS,
  CONFIRMATION_DECISION,
  LIFECYCLE,
  NOTIFICATION_TYPE,
  ProjectCompletion,
  RECRUITMENT_STATUS,
  StudentProfile,
  Team,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { notify, notifyMany } from '../notifications/notifications.service.js';
import { assertLeader, getTeamOrThrow } from '../teams/teams.service.js';

const same = (a, b) => String(a) === String(b);
const oid = (v) => new mongoose.Types.ObjectId(String(v));

function assertGitHubRepoUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (u.protocol === 'https:' && ['github.com', 'www.github.com'].includes(u.hostname) && parts.length >= 2) return;
  } catch {
    /* fallthrough */
  }
  throw ApiError.validation('Validation failed', [
    { field: 'repositoryUrl', message: 'Enter a GitHub repository URL like https://github.com/owner/repo' },
  ]);
}

export async function startProject(userId, teamId) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  const updated = await Team.findOneAndUpdate(
    { _id: team._id, lifecycleStatus: LIFECYCLE.RECRUITING },
    { $set: { lifecycleStatus: LIFECYCLE.IN_PROGRESS, startedAt: new Date() } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('Only a recruiting team can be started');
  await notifyMany(
    updated.members.map((m) => m.user).filter((u) => !same(u, userId)),
    {
      type: NOTIFICATION_TYPE.TEAM_UPDATED,
      title: 'Project started',
      message: `${updated.name} is now in progress.`,
      entityType: 'Team',
      entityId: updated._id,
      link: `/app/teams/${updated._id}`,
      dedupeKey: `team:${updated._id}:started`,
    },
  );
  return updated;
}

/**
 * Leader submits completion evidence. Stores an immutable member snapshot and
 * asks every non-leader participant to confirm. Solo teams are rejected: a
 * project nobody else can confirm earns no peer-confirmed credit.
 */
export async function submitCompletion(userId, teamId, { description, repositoryUrl, demoUrl }) {
  const team = await getTeamOrThrow(teamId);
  assertLeader(team, userId);
  assertGitHubRepoUrl(repositoryUrl);
  const existing = await ProjectCompletion.findOne({ team: team._id }).select('status').lean();
  if (existing && [COMPLETION_STATUS.PENDING, COMPLETION_STATUS.COMPLETED].includes(existing.status)) {
    throw new ApiError(409, 'DUPLICATE_COMPLETION', 'A completion request already exists for this team');
  }
  if (team.lifecycleStatus !== LIFECYCLE.IN_PROGRESS) {
    throw ApiError.conflict('Start the project before submitting completion');
  }
  if (team.members.length < 2) {
    throw new ApiError(
      422,
      'SOLO_PROJECT',
      'Peer-confirmed completion needs at least one other team member to confirm the project',
    );
  }

  const profiles = await StudentProfile.find({ user: { $in: team.members.map((m) => m.user) } })
    .select('user fullName')
    .lean();
  const nameBy = new Map(profiles.map((p) => [String(p.user), p.fullName]));
  const memberSnapshot = team.members.map((m) => ({
    user: m.user,
    fullName: nameBy.get(String(m.user)) ?? 'Member',
    role: m.role,
    isLeader: same(m.user, team.leader),
  }));

  const now = new Date();
  const fields = {
    teamName: team.name,
    submittedBy: userId,
    memberSnapshot,
    repositoryUrl,
    demoUrl: demoUrl || undefined,
    description,
    confirmations: [],
    status: COMPLETION_STATUS.PENDING,
    submittedAt: now,
  };

  let record = await ProjectCompletion.findOne({ team: team._id });
  if (record && [COMPLETION_STATUS.PENDING, COMPLETION_STATUS.COMPLETED].includes(record.status)) {
    throw new ApiError(409, 'DUPLICATE_COMPLETION', 'A completion request already exists for this team');
  }
  if (record) {
    // Resubmission after a dispute or withdrawal — conditional on the previous status.
    record = await ProjectCompletion.findOneAndUpdate(
      { _id: record._id, status: { $in: [COMPLETION_STATUS.DISPUTED, COMPLETION_STATUS.WITHDRAWN] } },
      {
        $set: fields,
        $inc: { attempt: 1 },
        $push: { auditLog: { action: 'RESUBMITTED', actor: userId, attempt: record.attempt + 1, at: now } },
      },
      { new: true },
    );
    if (!record) throw new ApiError(409, 'DUPLICATE_COMPLETION', 'A completion request already exists for this team');
  } else {
    try {
      record = await ProjectCompletion.create({
        team: team._id,
        ...fields,
        auditLog: [{ action: 'SUBMITTED', actor: userId, attempt: 1, at: now }],
      });
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, 'DUPLICATE_COMPLETION', 'A completion request already exists for this team');
      throw err;
    }
  }

  await Team.updateOne(
    { _id: team._id, lifecycleStatus: LIFECYCLE.IN_PROGRESS },
    { $set: { lifecycleStatus: LIFECYCLE.COMPLETION_PENDING, recruitmentStatus: RECRUITMENT_STATUS.CLOSED } },
  );

  await Promise.all(
    memberSnapshot
      .filter((m) => !m.isLeader)
      .map((m) =>
        notify({
          recipient: m.user,
          type: NOTIFICATION_TYPE.COMPLETION_CONFIRMATION_REQUESTED,
          title: 'Confirm project completion',
          message: `${team.name} was submitted as completed. Please confirm or dispute.`,
          entityType: 'ProjectCompletion',
          entityId: record._id,
          link: '/app/completions',
          dedupeKey: `completion:${record._id}:attempt:${record.attempt}:request`,
        }),
      ),
  );
  return record;
}

function requiredConfirmers(record) {
  return record.memberSnapshot.filter((m) => !m.isLeader).map((m) => String(m.user));
}

/** Recompute a user's cached count from the authoritative completion records. */
export async function recomputeCompletedCount(userId) {
  const count = await ProjectCompletion.countDocuments({ creditedUsers: oid(userId), status: COMPLETION_STATUS.COMPLETED });
  await StudentProfile.updateOne({ user: userId }, { $set: { completedProjectsCount: count } });
  return count;
}

/**
 * Award credit once. The conditional update (status PENDING → COMPLETED for the
 * current attempt) can succeed only once, making finalisation atomic and idempotent.
 */
async function finalizeIfConfirmed(recordId) {
  const record = await ProjectCompletion.findById(recordId).lean();
  if (!record || record.status !== COMPLETION_STATUS.PENDING) return record;
  const confirmed = new Set(
    record.confirmations.filter((c) => c.decision === CONFIRMATION_DECISION.CONFIRMED).map((c) => String(c.user)),
  );
  const needed = requiredConfirmers(record);
  if (needed.length < 1 || !needed.every((u) => confirmed.has(u))) return record;

  const now = new Date();
  const creditedUsers = record.memberSnapshot.map((m) => m.user);
  const completed = await ProjectCompletion.findOneAndUpdate(
    { _id: record._id, status: COMPLETION_STATUS.PENDING, attempt: record.attempt },
    {
      $set: { status: COMPLETION_STATUS.COMPLETED, completedAt: now, creditedUsers },
      $push: { auditLog: { action: 'COMPLETED', attempt: record.attempt, note: `${creditedUsers.length} members credited`, at: now } },
    },
    { new: true },
  ).lean();
  if (!completed) return ProjectCompletion.findById(recordId).lean();

  await Team.updateOne(
    { _id: record.team },
    { $set: { lifecycleStatus: LIFECYCLE.COMPLETED, completedAt: now, recruitmentStatus: RECRUITMENT_STATUS.CLOSED } },
  );
  await Promise.all(creditedUsers.map((u) => recomputeCompletedCount(u)));
  await notifyMany(creditedUsers, {
    type: NOTIFICATION_TYPE.PROJECT_COMPLETED,
    title: 'Project completed 🎉',
    message: `${record.teamName} is peer-confirmed as completed. +1 completed project.`,
    entityType: 'ProjectCompletion',
    entityId: record._id,
    link: '/app/completions',
    dedupeKey: `completion:${record._id}:completed`,
  });
  return completed;
}

export async function respondToCompletion(userId, completionId, { decision, comment }) {
  const record = await ProjectCompletion.findById(completionId).lean();
  if (!record) throw ApiError.notFound('Completion request not found');
  const member = record.memberSnapshot.find((m) => same(m.user, userId));
  if (!member) throw ApiError.forbidden('Only participating team members can respond');
  if (member.isLeader) throw ApiError.forbidden('The leader submitted this request and cannot confirm it');
  if (record.status !== COMPLETION_STATUS.PENDING) {
    throw new ApiError(409, 'NOT_PENDING', `This completion request is ${record.status.toLowerCase()}`);
  }

  const now = new Date();
  // Atomic: a member can respond only once per attempt.
  const updated = await ProjectCompletion.findOneAndUpdate(
    {
      _id: record._id,
      status: COMPLETION_STATUS.PENDING,
      attempt: record.attempt,
      'confirmations.user': { $ne: oid(userId) },
    },
    {
      $push: {
        confirmations: { user: userId, decision, comment, at: now },
        auditLog: { action: decision, actor: userId, attempt: record.attempt, note: comment, at: now },
      },
    },
    { new: true },
  ).lean();
  if (!updated) throw new ApiError(409, 'ALREADY_RESPONDED', 'You have already responded to this completion request');

  if (decision === CONFIRMATION_DECISION.DISPUTED) {
    const disputed = await ProjectCompletion.findOneAndUpdate(
      { _id: record._id, status: COMPLETION_STATUS.PENDING, attempt: record.attempt },
      { $set: { status: COMPLETION_STATUS.DISPUTED } },
      { new: true },
    ).lean();
    if (disputed) {
      await Team.updateOne(
        { _id: record.team, lifecycleStatus: LIFECYCLE.COMPLETION_PENDING },
        { $set: { lifecycleStatus: LIFECYCLE.IN_PROGRESS } },
      );
      await notify({
        recipient: record.submittedBy,
        type: NOTIFICATION_TYPE.COMPLETION_DISPUTED,
        title: 'Completion disputed',
        message: `${member.fullName} disputed the completion of ${record.teamName}.`,
        entityType: 'ProjectCompletion',
        entityId: record._id,
        link: `/app/teams/${record.team}`,
        dedupeKey: `completion:${record._id}:attempt:${record.attempt}:disputed`,
      });
    }
    return disputed ?? updated;
  }
  return finalizeIfConfirmed(record._id);
}

export async function withdrawCompletion(userId, completionId) {
  const record = await ProjectCompletion.findById(completionId).lean();
  if (!record) throw ApiError.notFound('Completion request not found');
  if (!same(record.submittedBy, userId)) throw ApiError.forbidden('Only the submitter can withdraw');
  const updated = await ProjectCompletion.findOneAndUpdate(
    { _id: record._id, status: COMPLETION_STATUS.PENDING },
    {
      $set: { status: COMPLETION_STATUS.WITHDRAWN },
      $push: { auditLog: { action: 'WITHDRAWN', actor: userId, attempt: record.attempt, at: new Date() } },
    },
    { new: true },
  ).lean();
  if (!updated) throw ApiError.conflict('Only pending completion requests can be withdrawn');
  await Team.updateOne(
    { _id: record.team, lifecycleStatus: LIFECYCLE.COMPLETION_PENDING },
    { $set: { lifecycleStatus: LIFECYCLE.IN_PROGRESS } },
  );
  return updated;
}

export async function serializeCompletion(record, viewerId) {
  if (!record) return null;
  const r = record.toObject ? record.toObject() : record;
  const needed = requiredConfirmers(r);
  const responses = new Map(r.confirmations.map((c) => [String(c.user), c]));
  return {
    id: String(r._id),
    teamId: String(r.team),
    teamName: r.teamName,
    status: r.status,
    attempt: r.attempt,
    description: r.description,
    repositoryUrl: r.repositoryUrl,
    demoUrl: r.demoUrl ?? null,
    submittedBy: String(r.submittedBy),
    submittedAt: r.submittedAt,
    completedAt: r.completedAt ?? null,
    verificationLabel: 'Peer-confirmed completion (not independently verified)',
    members: r.memberSnapshot.map((m) => {
      const c = responses.get(String(m.user));
      return {
        id: String(m.user),
        fullName: m.fullName,
        role: m.role,
        isLeader: m.isLeader,
        response: m.isLeader ? 'SUBMITTER' : c?.decision ?? 'PENDING',
        comment: c?.comment ?? null,
        respondedAt: c?.at ?? null,
      };
    }),
    confirmationsRequired: needed.length,
    confirmationsReceived: r.confirmations.filter((c) => c.decision === CONFIRMATION_DECISION.CONFIRMED).length,
    credited: (r.creditedUsers ?? []).map(String),
    auditLog: (r.auditLog ?? []).map((a) => ({
      action: a.action,
      actor: a.actor ? String(a.actor) : null,
      attempt: a.attempt,
      note: a.note ?? null,
      at: a.at,
    })),
    viewerCanRespond: Boolean(
      viewerId &&
        r.status === COMPLETION_STATUS.PENDING &&
        needed.includes(String(viewerId)) &&
        !responses.has(String(viewerId)),
    ),
  };
}

export async function getTeamCompletion(teamId, viewerId) {
  const record = await ProjectCompletion.findOne({ team: teamId }).lean();
  return serializeCompletion(record, viewerId);
}

export async function listForUser(userId) {
  const uid = oid(userId);
  const [pending, history, submitted] = await Promise.all([
    ProjectCompletion.find({
      status: COMPLETION_STATUS.PENDING,
      memberSnapshot: { $elemMatch: { user: uid, isLeader: false } },
      'confirmations.user': { $ne: uid },
    })
      .sort({ submittedAt: -1 })
      .lean(),
    ProjectCompletion.find({ creditedUsers: uid, status: COMPLETION_STATUS.COMPLETED }).sort({ completedAt: -1 }).lean(),
    ProjectCompletion.find({ submittedBy: uid, status: { $in: [COMPLETION_STATUS.PENDING, COMPLETION_STATUS.DISPUTED] } })
      .sort({ submittedAt: -1 })
      .lean(),
  ]);
  const map = (list) => Promise.all(list.map((r) => serializeCompletion(r, userId)));
  return { pendingConfirmations: await map(pending), completed: await map(history), submitted: await map(submitted) };
}

export async function completedHistoryFor(userId) {
  const records = await ProjectCompletion.find({ creditedUsers: oid(userId), status: COMPLETION_STATUS.COMPLETED })
    .sort({ completedAt: -1 })
    .select('team teamName repositoryUrl demoUrl completedAt memberSnapshot')
    .lean();
  return records.map((r) => ({
    teamId: String(r.team),
    teamName: r.teamName,
    repositoryUrl: r.repositoryUrl,
    demoUrl: r.demoUrl ?? null,
    completedAt: r.completedAt,
    memberCount: r.memberSnapshot.length,
    role: r.memberSnapshot.find((m) => same(m.user, userId))?.role ?? null,
    verificationLabel: 'Peer-confirmed',
  }));
}

/** Authoritative completed-project counts for many users (used by ranking). */
export async function completedCountsFor(userIds) {
  const ids = userIds.map(oid);
  const rows = await ProjectCompletion.aggregate([
    { $match: { status: COMPLETION_STATUS.COMPLETED, creditedUsers: { $in: ids } } },
    { $unwind: '$creditedUsers' },
    { $match: { creditedUsers: { $in: ids } } },
    { $group: { _id: '$creditedUsers', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}
