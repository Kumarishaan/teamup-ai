import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import {
  DATA_SOURCE,
  GitHubAnalytics,
  GITHUB_VERIFICATION,
  SCAN_STATUS,
  StudentProfile,
  User,
} from '../src/models/index.js';
import { aggregateRepositories } from '../src/modules/github/github.detect.js';

let mongo;

export async function startDb() {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('teamup_test'));
  await mongoose.connection.syncIndexes();
  return mongoose.connection;
}

export async function stopDb() {
  await mongoose.disconnect();
  await mongo?.stop();
}

export async function clearDb() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export const app = createApp();

let seq = 0;

/** Register through the API (native client → bearer token in body). */
export async function registerUser(overrides = {}) {
  seq += 1;
  const body = {
    fullName: `Student ${seq}`,
    email: `student${seq}@test.dev`,
    password: 'Passw0rd!',
    confirmPassword: 'Passw0rd!',
    college: 'Test College',
    githubUrl: `https://github.com/student-${seq}`,
    ...overrides,
  };
  const res = await request(app).post('/api/v1/auth/register').set('X-Client-Platform', 'native').send(body);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.session.token, user: res.body.data.user, body };
}

/**
 * Create a verified, onboarded student with optional synthetic GitHub repos.
 * repos: [{ name, technologies: [...], fork?, empty? }]
 */
export async function createStudent({ name, skills = ['react'], repos = [], availability = 'AVAILABLE', scanStatus = SCAN_STATUS.COMPLETE, verified = true } = {}) {
  const { token, user } = await registerUser(name ? { fullName: name } : {});
  const ghUser = user.github.submittedUsername;
  seq += 1;
  if (verified) {
    await User.updateOne(
      { _id: user.id },
      {
        $set: {
          status: 'ACTIVE',
          'github.accountId': 500000 + seq,
          'github.username': ghUser,
          'github.profileUrl': `https://github.com/${ghUser}`,
          'github.verificationStatus': GITHUB_VERIFICATION.VERIFIED,
          'github.verifiedAt': new Date(),
        },
      },
    );
  }
  await StudentProfile.updateOne(
    { user: user.id },
    { $set: { skills, availability: { status: availability, commitment: 'FLEXIBLE' }, onboardingCompleted: true } },
  );
  const repositories = repos.map((r, i) => ({
    repoId: seq * 1000 + i,
    name: r.name,
    url: `https://github.com/${ghUser}/${r.name}`,
    isFork: Boolean(r.fork),
    isEmpty: Boolean(r.empty),
    isArchived: false,
    eligible: !r.fork && !r.empty,
    technologies: r.technologies,
  }));
  await GitHubAnalytics.create({
    user: user.id,
    githubUsername: ghUser,
    ...aggregateRepositories(repositories),
    repositories,
    scanStatus,
    dataSource: DATA_SOURCE.GITHUB_API,
  });
  return { id: user.id, token, username: ghUser };
}

/** Supertest wrapper authenticated with a bearer token. */
export function as(token) {
  const wrap = (method) => (url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), delete: wrap('delete') };
}

export function teamPayload(overrides = {}) {
  return {
    name: 'Fintech Builders',
    type: 'HACKATHON',
    eventName: 'Microland Hackathon',
    description: 'Building a fintech app for students in 24 hours.',
    requiredSkills: ['React.js', 'node'],
    requiredRoles: ['Frontend', 'Backend'],
    maxSize: 3,
    deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    ...overrides,
  };
}

/** Build a fetch mock from a routing function: (url, init) => { status, body, headers }. */
export function mockFetch(route) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const r = (await route(String(url), init)) ?? { status: 404, body: { message: 'Not Found' } };
    const headers = new Headers(r.headers || {});
    const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? null);
    return new Response(r.status === 204 ? null : text, { status: r.status ?? 200, headers });
  };
  fn.calls = calls;
  return fn;
}
