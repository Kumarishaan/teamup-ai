import mongoose from 'mongoose';
import {
  GITHUB_VERIFICATION,
  Invitation,
  INVITATION_STATUS,
  INVITATION_TYPE,
  NOTIFICATION_TYPE,
  RECRUITMENT_STATUS,
  ROSTER_MUTABLE_STATES,
  StudentProfile,
  Team,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { serializeMiniUser } from '../../utils/serializers.js';
import { notify } from '../notifications/notifications.service.js';
import { addMemberAtomic, isMember } from '../teams/teams.service.js';

const same = (a, b) => String(a) === String(b);

async function nameOf(userId) {
  const p = await StudentProfile.findOne({ user: userId }).select('fullName').lean();
  return p?.fullName ?? 'A student';
}

function duplicateGuard(err) {
  if (err?.code === 11000) {
    throw new ApiError(
      409,
      'DUPLICATE_REQUEST',
      'There is already a pending invitation or join request between this student and team',
    );
  }
  throw err;
}

function assertTeamAcceptsMembers(team) {
  if (!ROSTER_MUTABLE_STATES.includes(team.lifecycleStatus)) {
    throw new ApiError(409, 'TEAM_NOT_ACTIVE', 'This team is no longer accepting members');
  }
  if (team.memberCount >= team.maxSize) throw new ApiError(409, 'TEAM_FULL', 'This team is already full');
}

/** Leader invites a student. Used directly and by the AI approval endpoint. */
export async function sendInvitation(leaderId, { teamId, receiverId, message = '', proposedRole, source = 'DIRECT' }) {
  const team = await Team.findById(teamId).lean();
  if (!team) throw ApiError.notFound('Team not found');
  if (!same(team.leader, leaderId)) throw ApiError.forbidden('Only the team leader can send invitations');
  if (same(receiverId, leaderId)) throw ApiError.badRequest('You cannot invite yourself');
  assertTeamAcceptsMembers(team);

  const receiver = await User.findById(receiverId).lean();
  if (!receiver || receiver.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED) {
    throw ApiError.notFound('Student not found or not GitHub-verified');
  }
  if (isMember(team, receiverId)) throw new ApiError(409, 'ALREADY_MEMBER', 'This student is already a team member');

  let invitation;
  try {
    invitation = await Invitation.create({
      team: team._id,
      sender: leaderId,
      receiver: receiverId,
      applicant: receiverId,
      type: INVITATION_TYPE.INVITATION,
      message,
      proposedRole,
      source,
    });
  } catch (err) {
    duplicateGuard(err);
  }

  await notify({
    recipient: receiverId,
    type: NOTIFICATION_TYPE.INVITATION_RECEIVED,
    title: 'Team invitation',
    message: `${await nameOf(leaderId)} invited you to join ${team.name}${proposedRole ? ` as ${proposedRole}` : ''}.`,
    entityType: 'Invitation',
    entityId: invitation._id,
    link: '/app/invitations',
    dedupeKey: `invitation:${invitation._id}:created`,
  });
  return invitation;
}

/** Student asks to join. Never adds the student directly — the leader decides. */
export async function requestToJoin(userId, { teamId, message = '', source = 'DIRECT' }) {
  const team = await Team.findById(teamId).lean();
  if (!team) throw ApiError.notFound('Team not found');
  if (same(team.leader, userId) || isMember(team, userId)) {
    throw new ApiError(409, 'ALREADY_MEMBER', 'You are already a member of this team');
  }
  if (team.recruitmentStatus !== RECRUITMENT_STATUS.OPEN) {
    throw new ApiError(409, 'RECRUITMENT_CLOSED', 'This team is not recruiting right now');
  }
  assertTeamAcceptsMembers(team);

  let request;
  try {
    request = await Invitation.create({
      team: team._id,
      sender: userId,
      receiver: team.leader,
      applicant: userId,
      type: INVITATION_TYPE.JOIN_REQUEST,
      message,
      source,
    });
  } catch (err) {
    duplicateGuard(err);
  }

  await notify({
    recipient: team.leader,
    type: NOTIFICATION_TYPE.JOIN_REQUEST_RECEIVED,
    title: 'New join request',
    message: `${await nameOf(userId)} wants to join ${team.name}.`,
    entityType: 'Invitation',
    entityId: request._id,
    link: '/app/invitations',
    dedupeKey: `invitation:${request._id}:created`,
  });
  return request;
}

/**
 * Accept or reject. Authorization:
 *  - INVITATION   → only the invited student responds.
 *  - JOIN_REQUEST → only the team's current leader responds.
 * Acceptance first claims the invitation atomically (PENDING → ACCEPTED), then
 * adds the member atomically; if the team filled up meanwhile the claim is
 * rolled back to PENDING and a TEAM_FULL error is returned.
 */
export async function respond(userId, invitationId, action) {
  const invitation = await Invitation.findById(invitationId).lean();
  if (!invitation) throw ApiError.notFound('Invitation not found');
  const team = await Team.findById(invitation.team).lean();
  if (!team) throw ApiError.notFound('Team not found');

  const authorized =
    invitation.type === INVITATION_TYPE.INVITATION ? same(invitation.applicant, userId) : same(team.leader, userId);
  if (!authorized) throw ApiError.forbidden('You cannot respond to this request');
  if (invitation.status !== INVITATION_STATUS.PENDING) {
    throw new ApiError(409, 'ALREADY_RESPONDED', `This request was already ${invitation.status.toLowerCase()}`);
  }

  const nextStatus = action === 'accept' ? INVITATION_STATUS.ACCEPTED : INVITATION_STATUS.REJECTED;
  const claimed = await Invitation.findOneAndUpdate(
    { _id: invitation._id, status: INVITATION_STATUS.PENDING },
    { $set: { status: nextStatus, respondedAt: new Date() } },
    { new: true },
  );
  if (!claimed) throw new ApiError(409, 'ALREADY_RESPONDED', 'This request was already handled');

  if (action === 'accept') {
    try {
      await addMemberAtomic(team._id, invitation.applicant, invitation.proposedRole || 'Member');
    } catch (err) {
      const keepPending = err.code === 'TEAM_FULL';
      await Invitation.updateOne(
        { _id: invitation._id },
        keepPending
          ? { $set: { status: INVITATION_STATUS.PENDING }, $unset: { respondedAt: 1 } }
          : { $set: { status: INVITATION_STATUS.CANCELLED } },
      );
      throw err;
    }
  }

  const isInvite = invitation.type === INVITATION_TYPE.INVITATION;
  const accepted = action === 'accept';
  const recipient = isInvite ? invitation.sender : invitation.applicant;
  const applicantName = await nameOf(invitation.applicant);
  await notify({
    recipient,
    type: isInvite
      ? accepted ? NOTIFICATION_TYPE.INVITATION_ACCEPTED : NOTIFICATION_TYPE.INVITATION_REJECTED
      : accepted ? NOTIFICATION_TYPE.JOIN_REQUEST_ACCEPTED : NOTIFICATION_TYPE.JOIN_REQUEST_REJECTED,
    title: isInvite
      ? `Invitation ${accepted ? 'accepted' : 'declined'}`
      : `Join request ${accepted ? 'approved' : 'declined'}`,
    message: isInvite
      ? `${applicantName} ${accepted ? 'joined' : 'declined to join'} ${team.name}.`
      : `Your request to join ${team.name} was ${accepted ? 'approved' : 'declined'}.`,
    entityType: 'Team',
    entityId: team._id,
    link: accepted ? `/app/teams/${team._id}` : '/app/invitations',
    dedupeKey: `invitation:${invitation._id}:${nextStatus}`,
  });

  if (accepted) {
    const others = team.members.map((m) => m.user).filter((u) => !same(u, recipient) && !same(u, userId));
    await Promise.all(
      others.map((member) =>
        notify({
          recipient: member,
          type: NOTIFICATION_TYPE.MEMBER_JOINED,
          title: 'New teammate',
          message: `${applicantName} joined ${team.name}.`,
          entityType: 'Team',
          entityId: team._id,
          link: `/app/teams/${team._id}`,
          dedupeKey: `invitation:${invitation._id}:joined`,
        }),
      ),
    );
  }
  return claimed;
}

/** Only the sender may cancel their own pending invitation / request. */
export async function cancel(userId, invitationId) {
  const updated = await Invitation.findOneAndUpdate(
    { _id: invitationId, sender: userId, status: INVITATION_STATUS.PENDING },
    { $set: { status: INVITATION_STATUS.CANCELLED, respondedAt: new Date() } },
    { new: true },
  );
  if (!updated) {
    const exists = await Invitation.findById(invitationId).lean();
    if (!exists) throw ApiError.notFound('Invitation not found');
    if (!same(exists.sender, userId)) throw ApiError.forbidden('Only the sender can cancel this request');
    throw new ApiError(409, 'ALREADY_RESPONDED', 'Only pending requests can be cancelled');
  }
  return updated;
}

export async function list(userId, { direction, status, page, limit }) {
  const uid = new mongoose.Types.ObjectId(String(userId));
  const filter = direction === 'incoming' ? { receiver: uid } : { sender: uid };
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Invitation.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Invitation.countDocuments(filter),
  ]);
  return { items: await serializeInvitations(items), total };
}

export async function serializeInvitations(items) {
  const userIds = [...new Set(items.flatMap((i) => [String(i.sender), String(i.receiver), String(i.applicant)]))];
  const teamIds = [...new Set(items.map((i) => String(i.team)))];
  const [users, profiles, teams] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('github').lean(),
    StudentProfile.find({ user: { $in: userIds } }).select('user fullName profileImage').lean(),
    Team.find({ _id: { $in: teamIds } }).select('name type eventName memberCount maxSize lifecycleStatus').lean(),
  ]);
  const pBy = new Map(profiles.map((p) => [String(p.user), p]));
  const uBy = new Map(users.map((u) => [String(u._id), serializeMiniUser(u, pBy.get(String(u._id)))]));
  const tBy = new Map(teams.map((t) => [String(t._id), t]));
  return items.map((i) => {
    const t = tBy.get(String(i.team));
    return {
      id: String(i._id),
      type: i.type,
      status: i.status,
      source: i.source,
      message: i.message,
      proposedRole: i.proposedRole ?? null,
      createdAt: i.createdAt,
      respondedAt: i.respondedAt ?? null,
      team: t
        ? { id: String(t._id), name: t.name, type: t.type, eventName: t.eventName, memberCount: t.memberCount, maxSize: t.maxSize, lifecycleStatus: t.lifecycleStatus }
        : { id: String(i.team), name: 'Deleted team' },
      sender: uBy.get(String(i.sender)) ?? { id: String(i.sender) },
      receiver: uBy.get(String(i.receiver)) ?? { id: String(i.receiver) },
      applicant: uBy.get(String(i.applicant)) ?? { id: String(i.applicant) },
    };
  });
}
