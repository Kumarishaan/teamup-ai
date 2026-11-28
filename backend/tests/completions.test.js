import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { ProjectCompletion, StudentProfile, Team } from '../src/models/index.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);

const evidence = {
  description: 'We built a working fintech prototype and demoed it to judges.',
  repositoryUrl: 'https://github.com/team/fintech-app',
  demoUrl: 'https://demo.example.com',
};

async function teamWith(n) {
  const leader = await createStudent({ name: 'Leader' });
  const team = (await as(leader.token).post('/api/v1/teams').send(teamPayload({ maxSize: 5 }))).body.data;
  const members = [];
  for (let i = 0; i < n; i += 1) {
    const m = await createStudent({ name: `Member ${i}` });
    const jr = await as(m.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    await as(leader.token).post(`/api/v1/invitations/${jr.body.data.id}/respond`).send({ action: 'accept' });
    members.push(m);
  }
  return { leader, team, members };
}

const count = async (id) => (await StudentProfile.findOne({ user: id }).lean()).completedProjectsCount;

describe('peer-confirmed completion', () => {
  test('full workflow: start → submit → all confirm → credit once per member', async () => {
    const { leader, team, members } = await teamWith(2);
    const early = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal(early.status, 409, 'must start the project first');

    await as(leader.token).post(`/api/v1/teams/${team.id}/start`).expect(200);
    const sub = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal(sub.status, 201);
    assert.equal(sub.body.data.members.length, 3, 'snapshot of participants');
    assert.equal(sub.body.data.verificationLabel.includes('Peer-confirmed'), true);
    assert.equal((await Team.findById(team.id).lean()).lifecycleStatus, 'COMPLETION_PENDING');

    const dup = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal(dup.body.error.code, 'DUPLICATE_COMPLETION');

    const pending = await as(members[0].token).get('/api/v1/completions');
    assert.equal(pending.body.data.pendingConfirmations.length, 1);

    const id = sub.body.data.id;
    const r1 = await as(members[0].token).post(`/api/v1/completions/${id}/respond`).send({ decision: 'CONFIRMED' });
    assert.equal(r1.body.data.status, 'PENDING', 'incomplete confirmation → no credit');
    assert.equal(await count(leader.id), 0);

    const repeat = await as(members[0].token).post(`/api/v1/completions/${id}/respond`).send({ decision: 'CONFIRMED' });
    assert.equal(repeat.body.error.code, 'ALREADY_RESPONDED');

    const r2 = await as(members[1].token).post(`/api/v1/completions/${id}/respond`).send({ decision: 'CONFIRMED' });
    assert.equal(r2.body.data.status, 'COMPLETED');
    for (const u of [leader, ...members]) assert.equal(await count(u.id), 1);
    assert.equal((await Team.findById(team.id).lean()).lifecycleStatus, 'COMPLETED');

    const history = await as(members[1].token).get('/api/v1/completions');
    assert.equal(history.body.data.completed.length, 1);
    const record = await ProjectCompletion.findById(id).lean();
    assert.deepEqual(record.auditLog.map((a) => a.action), ['SUBMITTED', 'CONFIRMED', 'CONFIRMED', 'COMPLETED']);
  });

  test('solo projects cannot receive peer-confirmed credit', async () => {
    const { leader, team } = await teamWith(0);
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`).expect(200);
    const res = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal(res.body.error.code, 'SOLO_PROJECT');
  });

  test('authorization: only leader submits; only non-leader participants confirm', async () => {
    const { leader, team, members } = await teamWith(1);
    const outsider = await createStudent();
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`);
    assert.equal((await as(members[0].token).post(`/api/v1/teams/${team.id}/completion`).send(evidence)).status, 403);
    const sub = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    const id = sub.body.data.id;
    assert.equal((await as(leader.token).post(`/api/v1/completions/${id}/respond`).send({ decision: 'CONFIRMED' })).status, 403);
    assert.equal((await as(outsider.token).post(`/api/v1/completions/${id}/respond`).send({ decision: 'CONFIRMED' })).status, 403);
  });

  test('dispute blocks credit; resubmission works; members joining later are not in the snapshot', async () => {
    const { leader, team, members } = await teamWith(1);
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`);
    const sub = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    const noReason = await as(members[0].token).post(`/api/v1/completions/${sub.body.data.id}/respond`).send({ decision: 'DISPUTED' });
    assert.equal(noReason.status, 422);
    const d = await as(members[0].token)
      .post(`/api/v1/completions/${sub.body.data.id}/respond`)
      .send({ decision: 'DISPUTED', comment: 'The demo never worked' });
    assert.equal(d.body.data.status, 'DISPUTED');
    assert.equal(await count(leader.id), 0);
    assert.equal((await Team.findById(team.id).lean()).lifecycleStatus, 'IN_PROGRESS');

    const late = await createStudent();
    await as(leader.token).patch(`/api/v1/teams/${team.id}/recruitment`).send({ status: 'OPEN' }).expect(200);
    const jr =await as(late.token).post('/api/v1/invitations/join-requests').send({ teamId: team.id });
    await as(leader.token).post(`/api/v1/invitations/${jr.body.data.id}/respond`).send({ action: 'accept' });

    const re = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal(re.status, 201);
    assert.equal(re.body.data.attempt, 2);
    assert.equal(re.body.data.members.length, 3, 'resubmission snapshots current members');
    await as(members[0].token).post(`/api/v1/completions/${re.body.data.id}/respond`).send({ decision: 'CONFIRMED' });
    assert.equal(await count(leader.id), 0, 'late member must also confirm');
    await as(late.token).post(`/api/v1/completions/${re.body.data.id}/respond`).send({ decision: 'CONFIRMED' });
    assert.equal(await count(leader.id), 1);
    assert.equal(await count(late.id), 1);
  });

  test('roster is frozen while completion is pending', async () => {
    const { leader, team, members } = await teamWith(1);
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`);
    await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    assert.equal((await as(members[0].token).post(`/api/v1/teams/${team.id}/leave`)).status, 409);
  });

  test('CONCURRENCY: parallel final confirmations award credit exactly once', async () => {
    const { leader, team, members } = await teamWith(3);
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`);
    const sub = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send(evidence);
    await Promise.all(
      members.map((m) => as(m.token).post(`/api/v1/completions/${sub.body.data.id}/respond`).send({ decision: 'CONFIRMED' })),
    );
    const record = await ProjectCompletion.findById(sub.body.data.id).lean();
    assert.equal(record.status, 'COMPLETED');
    assert.equal(record.auditLog.filter((a) => a.action === 'COMPLETED').length, 1);
    for (const u of [leader, ...members]) assert.equal(await count(u.id), 1);
  });

  test('repository URL must be a GitHub repository', async () => {
    const { leader, team } = await teamWith(1);
    await as(leader.token).post(`/api/v1/teams/${team.id}/start`);
    const res = await as(leader.token).post(`/api/v1/teams/${team.id}/completion`).send({ ...evidence, repositoryUrl: 'https://example.com/x' });
    assert.equal(res.status, 422);
  });
});
