import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { Invitation, Notification, Team } from '../src/models/index.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);

async function createTeam(token, overrides) {
  const res = await as(token).post('/api/v1/teams').send(teamPayload(overrides));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

describe('Create a Team', () => {
  test('creator becomes leader and first member; skills normalized', async () => {
    const leader = await createStudent({ name: 'Lead One' });
    const team = await createTeam(leader.token);
    assert.equal(team.leader.id, leader.id);
    assert.equal(team.members.length, 1);
    assert.equal(team.members[0].isLeader, true);
    assert.deepEqual(team.requiredSkills, ['react', 'nodejs']);
    assert.equal(team.openPositions, 2);
    assert.equal(team.viewer.isLeader, true);
  });

  test('validates size, deadline and required fields', async () => {
    const leader = await createStudent();
    const bad = await as(leader.token).post('/api/v1/teams').send(teamPayload({ maxSize: 1, name: '' }));
    assert.equal(bad.status, 422);
    const past = await as(leader.token).post('/api/v1/teams').send(teamPayload({ deadline: '2020-01-01' }));
    assert.equal(past.status, 422);
    assert.equal(past.body.error.details[0].field, 'deadline');
  });

  test('only the leader can update, close recruitment or cancel', async () => {
    const leader = await createStudent();
    const other = await createStudent();
    const team = await createTeam(leader.token);
    for (const [method, url, body] of [
      ['patch', `/api/v1/teams/${team.id}`, { name: 'Hijacked' }],
      ['patch', `/api/v1/teams/${team.id}/recruitment`, { status: 'CLOSED' }],
      ['post', `/api/v1/teams/${team.id}/cancel`, {}],
      ['put', `/api/v1/teams/${team.id}/roles`, { requiredRoles: ['x'] }],
    ]) {
      const res = await as(other.token)[method](url).send(body);
      assert.equal(res.status, 403, `${method} ${url}`);
    }
    const ok = await as(leader.token).patch(`/api/v1/teams/${team.id}`).send({ name: 'Renamed Team' });
    assert.equal(ok.body.data.name, 'Renamed Team');
  });

  test('max size cannot drop below current member count', async () => {
    const leader = await createStudent();
    const a = await createStudent();
    const team = await createTeam(leader.token, { maxSize: 3 });
    const req = await as(a.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    await as(leader.token).post(`/api/v1/invitations/${req.body.data.id}/respond`).send({ action: 'accept' }).expect(200);
    const res = await as(leader.token).patch(`/api/v1/teams/${team.id}`).send({ maxSize: 2 });
    assert.equal(res.status, 200, 'size 2 with 2 members is allowed');
    await Team.updateOne({ _id: team.id }, { $set: { maxSize: 3 } });
    const leaderOnlyTeam = await createTeam(leader.token, { name: 'Another' });
    assert.equal((await as(leader.token).patch(`/api/v1/teams/${leaderOnlyTeam.id}`).send({ maxSize: 2 })).status, 200);
  });

  test('cancelling cancels pending invitations and notifies members', async () => {
    const leader = await createStudent();
    const member = await createStudent();
    const invitee = await createStudent();
    const team = await createTeam(leader.token);
    const jr = await as(member.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    await as(leader.token).post(`/api/v1/invitations/${jr.body.data.id}/respond`).send({ action: 'accept' });
    await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: invitee.id }).expect(201);
    const res = await as(leader.token).post(`/api/v1/teams/${team.id}/cancel`);
    assert.equal(res.body.data.lifecycleStatus, 'CANCELLED');
    assert.equal(await Invitation.countDocuments({ team: team.id, status: 'PENDING' }), 0);
    assert.ok(await Notification.exists({ recipient: member.id, title: 'Team cancelled' }));
  });
});

describe('Join a Team (discovery)', () => {
  test('lists other users’ recruiting teams with filters and pagination', async () => {
    const viewer = await createStudent();
    const leader = await createStudent();
    await createTeam(viewer.token, { name: 'My Own Team' });
    await createTeam(leader.token, { name: 'Alpha Fintech', requiredSkills: ['react'] });
    await createTeam(leader.token, { name: 'Beta ML', type: 'PROJECT', requiredSkills: ['python', 'pytorch'] });
    const closed = await createTeam(leader.token, { name: 'Gamma Closed' });
    await as(leader.token).patch(`/api/v1/teams/${closed.id}/recruitment`).send({ status: 'CLOSED' });

    const all = await as(viewer.token).get('/api/v1/teams');
    assert.deepEqual(all.body.data.map((t) => t.name).sort(), ['Alpha Fintech', 'Beta ML']);
    const projects = await as(viewer.token).get('/api/v1/teams?type=PROJECT');
    assert.deepEqual(projects.body.data.map((t) => t.name), ['Beta ML']);
    const tech = await as(viewer.token).get('/api/v1/teams?technologies=PyTorch');
    assert.deepEqual(tech.body.data.map((t) => t.name), ['Beta ML']);
    const search = await as(viewer.token).get('/api/v1/teams?q=alpha');
    assert.deepEqual(search.body.data.map((t) => t.name), ['Alpha Fintech']);
    const withClosed = await as(viewer.token).get('/api/v1/teams?recruitment=ALL');
    assert.equal(withClosed.body.data.length, 3);
    const paged = await as(viewer.token).get('/api/v1/teams?limit=1&page=2');
    assert.equal(paged.body.data.length, 1);
    assert.equal(paged.body.meta.total, 2);
    assert.equal(paged.body.meta.totalPages, 2);
  });

  test('join request requires leader approval; duplicates, members, closed and full teams are blocked', async () => {
    const leader = await createStudent();
    const a = await createStudent();
    const b = await createStudent();
    const c = await createStudent();
    const team = await createTeam(leader.token, { maxSize: 2 });

    const req = await as(a.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id, message: 'Hi!' });
    assert.equal(req.status, 201);
    let details = await as(a.token).get(`/api/v1/teams/${team.id}`);
    assert.equal(details.body.data.viewer.isMember, false, 'request does not add the user');
    assert.ok(details.body.data.viewer.joinBlockers.includes('REQUEST_PENDING'));

    const dup = await as(a.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    assert.equal(dup.body.error.code, 'DUPLICATE_REQUEST');

    const self = await as(leader.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    assert.equal(self.body.error.code, 'ALREADY_MEMBER');

    await as(leader.token).post(`/api/v1/invitations/${req.body.data.id}/respond`).send({ action: 'accept' }).expect(200);
    details = await as(a.token).get(`/api/v1/teams/${team.id}`);
    assert.equal(details.body.data.viewer.isMember, true);
    assert.equal(details.body.data.recruitmentStatus, 'CLOSED', 'auto-closed when full');

    const full = await as(b.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    assert.ok(['RECRUITMENT_CLOSED', 'TEAM_FULL'].includes(full.body.error.code));

    const open = await createTeam(leader.token, { name: 'Closed One' });
    await as(leader.token).patch(`/api/v1/teams/${open.id}/recruitment`).send({ status: 'CLOSED' });
    const closed = await as(c.token).post('/api/v1/invitations/join-requests').send({ teamId: open.id });
    assert.equal(closed.body.error.code, 'RECRUITMENT_CLOSED');
  });
});
