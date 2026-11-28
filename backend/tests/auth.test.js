import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, as, clearDb, registerUser, startDb, stopDb } from './helpers.js';
import { User, StudentProfile } from '../src/models/index.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);

const valid = {
  fullName: 'Asha Rao',
  email: 'Asha@Example.com',
  password: 'Secret123',
  confirmPassword: 'Secret123',
  college: 'IIT Demo',
  githubUrl: 'https://github.com/asha-rao',
};

describe('registration', () => {
  test('creates user + profile, hashes password, sets httpOnly cookie for web', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(valid);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.email, 'asha@example.com');
    assert.equal(res.body.data.user.github.verificationStatus, 'PENDING');
    assert.equal(res.body.data.user.flags.githubVerified, false);
    assert.equal(res.body.data.session.token, undefined, 'web clients never receive the token in the body');
    assert.match(res.headers['set-cookie'][0], /teamup_session=.+HttpOnly/i);

    const user = await User.findOne({ email: 'asha@example.com' }).select('+passwordHash').lean();
    assert.ok(user.passwordHash.startsWith('$2'), 'bcrypt hash stored');
    assert.notEqual(user.passwordHash, valid.password);
    assert.equal(user.github.submittedUsername, 'asha-rao');
    assert.equal(user.github.accountId, undefined, 'submitted URL is not treated as verified ownership');
    assert.ok(await StudentProfile.exists({ user: user._id }));
  });

  test('rejects duplicate email (case-insensitive)', async () => {
    await request(app).post('/api/v1/auth/register').send(valid).expect(201);
    const res = await request(app).post('/api/v1/auth/register').send({ ...valid, email: 'ASHA@example.com' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CONFLICT');
  });

  test('validates input: mismatched passwords, weak password, invalid GitHub URL', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...valid, password: 'short', confirmPassword: 'other', githubUrl: 'https://gitlab.com/asha' });
    assert.equal(res.status, 422);
    const fields = res.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('password'));
    assert.ok(fields.includes('confirmPassword'));

    const repoUrl = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...valid, githubUrl: 'https://github.com/asha/some-repo' });
    assert.equal(repoUrl.status, 422);
    assert.equal(repoUrl.body.error.details[0].field, 'githubUrl');
  });

  test('missing GitHub URL is rejected (mandatory)', async () => {
    const { githubUrl: _omit, ...noGithub } = valid;
    const res = await request(app).post('/api/v1/auth/register').send(noGithub);
    assert.equal(res.status, 422);
  });
});

describe('login / session', () => {
  test('native login returns a bearer token; /auth/me works with it', async () => {
    await registerUser({ email: 'me@test.dev', password: 'Passw0rd!', confirmPassword: 'Passw0rd!' });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client-Platform', 'native')
      .send({ email: 'ME@test.dev', password: 'Passw0rd!' });
    assert.equal(login.status, 200);
    const me = await as(login.body.data.session.token).get('/api/v1/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, 'me@test.dev');
    assert.equal(me.body.data.passwordHash, undefined);
  });

  test('invalid credentials → 401 with the same message for unknown email and wrong password', async () => {
    await registerUser({ email: 'x@test.dev' });
    const wrongPw = await request(app).post('/api/v1/auth/login').send({ email: 'x@test.dev', password: 'nope12345' });
    const noUser = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@test.dev', password: 'nope12345' });
    assert.equal(wrongPw.status, 401);
    assert.equal(noUser.status, 401);
    assert.equal(wrongPw.body.error.message, noUser.body.error.message);
  });

  test('protected endpoints require authentication', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    assert.equal(res.status, 401);
    const bad = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer not-a-jwt');
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'SESSION_EXPIRED');
  });

  test('logout revokes the session immediately', async () => {
    const { token } = await registerUser();
    await as(token).post('/api/v1/auth/logout').expect(200);
    const res = await as(token).get('/api/v1/auth/me');
    assert.equal(res.status, 401);
  });

  test('cookie session: reads work, writes require the CSRF header', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send(valid).expect(201);
    await agent.get('/api/v1/auth/me').expect(200);
    const noHeader = await agent.post('/api/v1/auth/logout');
    assert.equal(noHeader.status, 403);
    await agent.post('/api/v1/auth/logout').set('X-Requested-With', 'TeamUpAI').expect(200);
  });
});

describe('pending GitHub verification restrictions', () => {
  test('unverified users cannot use team discovery, creation, search or AI', async () => {
    const { token } = await registerUser();
    for (const [method, url] of [
      ['get', '/api/v1/teams'],
      ['post', '/api/v1/teams'],
      ['get', '/api/v1/users'],
      ['post', '/api/v1/ai/assist'],
    ]) {
      const res = await as(token)[method](url).send({});
      assert.equal(res.status, 403, `${method} ${url}`);
      assert.equal(res.body.error.code, 'GITHUB_VERIFICATION_REQUIRED');
    }
  });

  test('users cannot set verification or completion counts via the profile endpoint', async () => {
    const { token, user } = await registerUser();
    await as(token)
      .put('/api/v1/profile')
      .send({ bio: 'hello', completedProjectsCount: 99, verificationStatus: 'VERIFIED', github: { verificationStatus: 'VERIFIED' } })
      .expect(200);
    const profile = await StudentProfile.findOne({ user: user.id }).lean();
    const account = await User.findById(user.id).lean();
    assert.equal(profile.completedProjectsCount, 0);
    assert.equal(account.github.verificationStatus, 'PENDING');
  });
});
