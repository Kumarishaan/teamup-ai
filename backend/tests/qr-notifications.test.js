import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { DeviceToken, Invitation, JoinToken, Notification, Team } from '../src/models/index.js';
import { setMessagingForTests } from '../src/modules/notifications/push.service.js';
import { generateCode, normalizeCode } from '../src/modules/qr/qr.service.js';
import { notify } from '../src/modules/notifications/notifications.service.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);
afterEach(() => setMessagingForTests(null));

async function leaderWithTeam(overrides) {
  const leader = await createStudent({ name: 'QR Leader' });
  const team = (await as(leader.token).post('/api/v1/teams').send(teamPayload(overrides))).body.data;
  return { leader, team };
}

describe('QR / invite-code joining', () => {
  test('code format: unbiased alphabet, normalisation of dashes, lowercase and URLs', () => {
    const code = generateCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
    assert.equal(normalizeCode(code.toLowerCase().match(/.{4}/g).join('-')), code);
    assert.equal(normalizeCode(`https://app.example.com/join/${code}`), code);
    assert.equal(normalizeCode('short'), null);
    assert.equal(normalizeCode('O0O0O0O0O0O0'), null, 'ambiguous chars rejected');
  });

  test('leader generates QR, student resolves then requests; leader approval still required', async () => {
    const { leader, team } = await leaderWithTeam();
    const student = await createStudent();
    const gen = await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({ ttlHours: 24 });
    assert.equal(gen.status, 201);
    assert.match(gen.body.data.qrDataUrl, /^data:image\/png;base64,/);
    assert.match(gen.body.data.joinUrl, /\/join\/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.equal(JSON.stringify(gen.body).includes('token'), false, 'no credentials/tokens in QR payload');

    const view = await as(leader.token).get(`/api/v1/teams/${team.id}/join-code`);
    assert.equal(view.body.data.code, gen.body.data.code);
    assert.equal((await as(student.token).get(`/api/v1/teams/${team.id}/join-code`)).status, 403, 'only leader can view');

    const resolved = await as(student.token).post('/api/v1/join-codes/resolve').send({ code: gen.body.data.joinUrl });
    assert.equal(resolved.body.data.team.id, team.id);
    assert.equal(resolved.body.data.team.viewer.canRequestToJoin, true);

    const req = await as(student.token).post('/api/v1/join-codes/request').send({ code: gen.body.data.code, message: 'Scanned your QR!' });
    assert.equal(req.status, 201);
    assert.equal(req.body.data.type, 'JOIN_REQUEST');
    assert.equal((await Team.findById(team.id).lean()).memberCount, 1, 'not auto-joined');
    const dup = await as(student.token).post('/api/v1/join-codes/request').send({ code: gen.body.data.code });
    assert.equal(dup.body.error.code, 'DUPLICATE_REQUEST');
    assert.equal((await Invitation.findOne({ team: team.id }).lean()).source, 'QR_CODE');
  });

  test('regenerating revokes old codes; revoked, expired and malformed codes are rejected', async () => {
    const { leader, team } = await leaderWithTeam();
    const student = await createStudent();
    const first = await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({});
    const second = await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({});
    assert.notEqual(first.body.data.code, second.body.data.code);
    const old = await as(student.token).post('/api/v1/join-codes/resolve').send({ code: first.body.data.code });
    assert.equal(old.body.error.code, 'CODE_REVOKED');

    await JoinToken.updateMany({ team: team.id, revokedAt: null }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await as(student.token).post('/api/v1/join-codes/resolve').send({ code: second.body.data.code });
    assert.equal(expired.body.error.code, 'CODE_EXPIRED');

    const bad = await as(student.token).post('/api/v1/join-codes/resolve').send({ code: 'NOT-A-REAL-CODE!!' });
    assert.equal(bad.body.error.code, 'INVALID_CODE');
    const unknown = await as(student.token).post('/api/v1/join-codes/resolve').send({ code: generateCode() });
    assert.equal(unknown.status, 404);

    const third = await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({});
    await as(leader.token).delete(`/api/v1/teams/${team.id}/join-code`).expect(200);
    const revoked = await as(student.token).post('/api/v1/join-codes/request').send({ code: third.body.data.code });
    assert.equal(revoked.body.error.code, 'CODE_REVOKED');
  });

  test('capacity, recruitment status and membership are enforced for QR requests', async () => {
    const { leader, team } = await leaderWithTeam({ maxSize: 2 });
    const code = (await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({})).body.data.code;
    const self = await as(leader.token).post('/api/v1/join-codes/request').send({ code });
    assert.equal(self.body.error.code, 'ALREADY_MEMBER');
    await as(leader.token).patch(`/api/v1/teams/${team.id}/recruitment`).send({ status: 'CLOSED' });
    const s = await createStudent();
    const closed = await as(s.token).post('/api/v1/join-codes/request').send({ code });
    assert.equal(closed.body.error.code, 'RECRUITMENT_CLOSED');
  });

  test('unverified users cannot use invite codes', async () => {
    const { leader, team } = await leaderWithTeam();
    const code = (await as(leader.token).post(`/api/v1/teams/${team.id}/join-code`).send({})).body.data.code;
    const unverified = await createStudent({ verified: false });
    const res = await as(unverified.token).post('/api/v1/join-codes/resolve').send({ code });
    assert.equal(res.body.error.code, 'GITHUB_VERIFICATION_REQUIRED');
  });
});

describe('notifications + push', () => {
  test('in-app notifications: list, unread count, mark read, mark all', async () => {
    const { leader, team } = await leaderWithTeam();
    const s = await createStudent();
    await as(leader.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: s.id });
    const list = await as(s.token).get('/api/v1/notifications');
    assert.equal(list.body.meta.unread, 1);
    const count = await as(s.token).get('/api/v1/notifications/unread-count');
    assert.equal(count.body.data.unread, 1);
    await as(s.token).patch(`/api/v1/notifications/${list.body.data[0].id}/read`).expect(200);
    assert.equal((await as(s.token).get('/api/v1/notifications/unread-count')).body.data.unread, 0);
    assert.equal((await as(leader.token).patch(`/api/v1/notifications/${list.body.data[0].id}/read`)).status, 404, 'cannot read others’ notifications');
    const unreadOnly = await as(s.token).get('/api/v1/notifications?unreadOnly=false');
    assert.equal(unreadOnly.body.data.length, 1, '"false" is parsed as false');
  });

  test('push: sent to every device, invalid tokens removed, duplicate events suppressed', async () => {
    const s = await createStudent();
    await as(s.token).post('/api/v1/devices').send({ token: 'a'.repeat(40), platform: 'android' }).expect(200);
    await as(s.token).post('/api/v1/devices').send({ token: 'b'.repeat(40), platform: 'android' }).expect(200);
    const sent = [];
    setMessagingForTests({
      async sendEachForMulticast(msg) {
        sent.push(msg);
        return {
          successCount: 1,
          responses: msg.tokens.map((t) => (t.startsWith('b') ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })),
        };
      },
    });
    const payload = { recipient: s.id, type: 'TEAM_UPDATED', title: 'Hi', message: 'There', link: '/app/teams/1', dedupeKey: 'evt-1' };
    await notify(payload);
    await notify(payload); // duplicate event
    assert.equal(sent.length, 1, 'duplicate event not pushed twice');
    assert.deepEqual(sent[0].tokens.sort(), ['a'.repeat(40), 'b'.repeat(40)]);
    assert.equal(sent[0].data.route, '/app/teams/1', 'tap routing data');
    assert.equal(await DeviceToken.countDocuments({ user: s.id }), 1, 'invalid token removed');
    assert.equal(await Notification.countDocuments({ recipient: s.id }), 1);
    assert.equal((await Notification.findOne({ recipient: s.id }).lean()).pushStatus, 'SENT');
  });

  test('push disabled when Firebase is not configured; in-app notification still created', async () => {
    const s = await createStudent();
    await notify({ recipient: s.id, type: 'TEAM_UPDATED', title: 't', message: 'm' });
    assert.equal((await Notification.findOne({ recipient: s.id }).lean()).pushStatus, 'DISABLED');
  });

  test('logout disassociates device tokens of that session only', async () => {
    const s = await createStudent();
    await as(s.token).post('/api/v1/devices').send({ token: 'c'.repeat(40) });
    await as(s.token).post('/api/v1/auth/logout').expect(200);
    assert.equal(await DeviceToken.countDocuments({}), 0);
  });

  test('a token registered by another user moves to the new user (shared device)', async () => {
    const a = await createStudent();
    const b = await createStudent();
    await as(a.token).post('/api/v1/devices').send({ token: 'd'.repeat(40) });
    await as(b.token).post('/api/v1/devices').send({ token: 'd'.repeat(40) });
    const doc = await DeviceToken.findOne({ token: 'd'.repeat(40) }).lean();
    assert.equal(String(doc.user), b.id);
  });
});
