import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { Invitation, Notification, Team } from '../src/models/index.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);

async function setup(maxSize = 3) {
  const leader = await createStudent({ name: 'Leader' });
  const res = await as(leader.token).post('/api/v1/teams').send(teamPayload({ maxSize }));
  return { leader, team: res.body.data };
}

describe('invitations', () => {
  test('leader invites → student sees it → accepts → becomes member with proposed role', async () => {
    const { leader, team } = await setup();
    const s = await createStudent({ name: 'Invitee' });
    const inv = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id, proposedRole: 'Backend', message: 'Join us' });
    assert.equal(inv.status, 201);

    const incoming = await as(s.token).get('/api/v1/invitations?direction=incoming&status=PENDING');
    assert.equal(incoming.body.data.length, 1);
    assert.equal(incoming.body.data[0].team.name, team.name);
    const outgoing = await as(leader.token).get('/api/v1/invitations?direction=outgoing');
    assert.equal(outgoing.body.data.length, 1);
    assert.ok(await Notification.exists({ recipient: s.id, type: 'INVITATION_RECEIVED' }));

    await as(s.token).post(`/api/v1/invitations/${inv.body.data.id}/respond`).send({ action: 'accept' }).expect(200);
    const t = await Team.findById(team.id).lean();
    assert.equal(t.memberCount, 2);
    assert.equal(t.members[1].role, 'Backend');
    assert.ok(await Notification.exists({ recipient: leader.id, type: 'INVITATION_ACCEPTED' }));
  });

  test('authorization: only the invitee responds to invitations; only the leader to join requests', async () => {
    const { leader, team } = await setup();
    const s = await createStudent();
    const outsider = await createStudent();
    const inv = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    assert.equal((await as(leader.token).post(`/api/v1/invitations/${inv.body.data.id}/respond`).send({ action: 'accept' })).status, 403);
    assert.equal((await as(outsider.token).post(`/api/v1/invitations/${inv.body.data.id}/respond`).send({ action: 'accept' })).status, 403);

    const jr = await as(outsider.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    assert.equal((await as(outsider.token).post(`/api/v1/invitations/${jr.body.data.id}/respond`).send({ action: 'accept' })).status, 403);
    assert.equal((await as(s.token).post(`/api/v1/invitations/${jr.body.data.id}/respond`).send({ action: 'accept' })).status, 403);

    const nonLeaderInvite = await as(s.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: outsider.id });
    assert.equal(nonLeaderInvite.status, 403);
  });

  test('no duplicate active invitations across both directions; reject and cancel flows', async () => {
    const { leader, team } = await setup();
    const s = await createStudent();
    const first = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    const again = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    assert.equal(again.body.error.code, 'DUPLICATE_REQUEST');
    const reverse = await as(s.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    assert.equal(reverse.body.error.code, 'DUPLICATE_REQUEST');

    assert.equal((await as(s.token).post(`/api/v1/invitations/${first.body.data.id}/cancel`)).status, 403, 'only sender cancels');
    await as(leader.token).post(`/api/v1/invitations/${first.body.data.id}/cancel`).expect(200);
    const afterCancel = await as(leader.token).post(`/api/v1/invitations/${first.body.data.id}/cancel`);
    assert.equal(afterCancel.body.error.code, 'ALREADY_RESPONDED');

    const second = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    assert.equal(second.status, 201, 're-invite allowed after cancel');
    await as(s.token).post(`/api/v1/invitations/${second.body.data.id}/respond`).send({ action: 'reject' }).expect(200);
    const repeat = await as(s.token).post(`/api/v1/invitations/${second.body.data.id}/respond`).send({ action: 'accept' });
    assert.equal(repeat.body.error.code, 'ALREADY_RESPONDED');
    assert.equal((await Team.findById(team.id).lean()).memberCount, 1);
  });

  test('cannot invite existing members or unverified students', async () => {
    const { leader, team } = await setup();
    const unverified = await createStudent({ verified: false });
    const res = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: unverified.id });
    assert.equal(res.status, 404);
    const self = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: leader.id });
    assert.equal(self.status, 400);
  });

  test('CONCURRENCY: simultaneous acceptances never exceed capacity', async () => {
    const { leader, team } = await setup(3); // leader + 2 open slots
    const students = await Promise.all(Array.from({ length: 6 }, () => createStudent()));
    const invites = [];
    for (const s of students) {
      const r = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
      invites.push({ s, id: r.body.data.id });
    }
    const results = await Promise.all(
      invites.map(({ s, id }) => as(s.token).post(`/api/v1/invitations/${id}/respond`).send({ action: 'accept' })),
    );
    const ok = results.filter((r) => r.status === 200).length;
    const full = results.filter((r) => r.body?.error?.code === 'TEAM_FULL').length;
    assert.equal(ok, 2);
    assert.equal(full, 4);

    const t = await Team.findById(team.id).lean();
    assert.equal(t.memberCount, 3);
    assert.equal(t.members.length, 3);
    assert.equal(new Set(t.members.map((m) => String(m.user))).size, 3, 'no duplicate members');
    assert.equal(await Invitation.countDocuments({ team: team.id, status: 'ACCEPTED' }), 2);
    assert.equal(await Invitation.countDocuments({ team: team.id, status: 'PENDING' }), 4, 'failed claims rolled back');
  });

  test('CONCURRENCY: the same invitation accepted twice in parallel adds the member once', async () => {
    const { leader, team } = await setup(5);
    const s = await createStudent();
    const inv = await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => as(s.token).post(`/api/v1/invitations/${inv.body.data.id}/respond`).send({ action: 'accept' })),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    const t = await Team.findById(team.id).lean();
    assert.equal(t.memberCount, 2);
  });
});

describe('membership management', () => {
  test('leave, remove and role assignment with permissions', async () => {
    const { leader, team } = await setup(4);
    const a = await createStudent();
    const b = await createStudent();
    for (const s of [a, b]) {
      const r = await as(s.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
      await as(leader.token).post(`/api/v1/invitations/${r.body.data.id}/respond`).send({ action: 'accept' });
    }
    const role = await as(leader.token).patch(`/api/v1/teams/${team.id}/members/${a.id}/role`).send({ role: 'Pitch Lead' });
    assert.equal(role.body.data.members.find((m) => m.id === a.id).role, 'Pitch Lead');
    assert.equal((await as(a.token).patch(`/api/v1/teams/${team.id}/members/${b.id}/role`).send({ role: 'x' })).status, 403);
    assert.equal((await as(a.token).delete(`/api/v1/teams/${team.id}/members/${b.id}`)).status, 403);

    await as(a.token).post(`/api/v1/teams/${team.id}/leave`).expect(200);
    await as(leader.token).delete(`/api/v1/teams/${team.id}/members/${b.id}`).expect(200);
    const t = await Team.findById(team.id).lean();
    assert.equal(t.memberCount, 1);
    assert.equal((await as(leader.token).post(`/api/v1/teams/${team.id}/leave`)).status, 409, 'leader cannot leave');

    const mine = await as(leader.token).get('/api/v1/teams/mine');
    assert.equal(mine.body.data.led.length, 1);
  });
});
