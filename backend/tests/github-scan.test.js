/**
 * GitHub analysis + OAuth tests. All GitHub responses are FIXTURES served by a
 * mocked fetch (clearly synthetic); no network calls are made.
 */
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, as, clearDb, mockFetch, registerUser, startDb, stopDb } from './helpers.js';
import { GitHubAnalytics, OAuthState, User } from '../src/models/index.js';
import { setGitHubFetch } from '../src/modules/github/github.client.js';
import { analyzeUser } from '../src/modules/github/github.analysis.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);
afterEach(() => setGitHubFetch(null));

const b64 = (obj) => Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)).toString('base64');

function repo(id, name, extra = {}) {
  return { id, name, full_name: `octo/${name}`, html_url: `https://github.com/octo/${name}`, fork: false, archived: false, size: 10, default_branch: 'main', pushed_at: `2026-0${(id % 9) + 1}-01T00:00:00Z`, ...extra };
}

async function verifiedUser(username = 'octo') {
  const { user, token } = await registerUser({ githubUrl: `https://github.com/${username}` });
  await User.updateOne(
    { _id: user.id },
    { $set: { 'github.verificationStatus': 'VERIFIED', 'github.username': username, 'github.accountId': 42 } },
  );
  return { id: user.id, token };
}

function fixtureGitHub({ repos, files = {}, trees = {}, languages = {}, failRepo, rateLimitAfter }) {
  let calls = 0;
  return mockFetch((url) => {
    calls += 1;
    if (rateLimitAfter && calls > rateLimitAfter) {
      return { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' }, body: { message: 'rate limit' } };
    }
    const u = new URL(url);
    const page = Number(u.searchParams.get('page') || 1);
    if (u.pathname === '/users/octo/repos') return { body: repos.slice((page - 1) * 100, page * 100) };
    const m = u.pathname.match(/^\/repos\/octo\/([^/]+)\/(languages|git\/trees|contents)\/?(.*)$/);
    if (!m) return null;
    const [, name, kind, rest] = m;
    if (name === failRepo) return { status: 500, body: { message: 'boom' } };
    if (kind === 'languages') return { body: languages[name] ?? { JavaScript: 1000 } };
    if (kind === 'git/trees') {
      if (trees[name] === 'EMPTY') return { status: 409, body: { message: 'Git Repository is empty.' } };
      return { body: { tree: (trees[name] ?? []).map((path) => ({ path, type: 'blob' })), truncated: false } };
    }
    const content = files[`${name}/${decodeURIComponent(rest)}`];
    return content == null ? null : { body: { type: 'file', encoding: 'base64', size: 100, content: b64(content) } };
  });
}

describe('repository analysis', () => {
  test('paginates, filters forks/empty, detects monorepo technologies, counts once per repo', async () => {
    const { id } = await verifiedUser();
    const many = Array.from({ length: 101 }, (_, i) => repo(1000 + i, `filler-${i}`, { pushed_at: '2020-01-01T00:00:00Z' }));
    const repos = [
      repo(1, 'fullstack'),
      repo(2, 'ml', {}),
      repo(3, 'forked', { fork: true }),
      repo(4, 'empty', { size: 0 }),
      repo(5, 'nocommits'),
      ...many,
    ];
    const fetch = fixtureGitHub({
      repos,
      trees: {
        fullstack: ['frontend/package.json', 'backend/package.json', 'Dockerfile', 'README.md'],
        ml: ['requirements.txt'],
        nocommits: 'EMPTY',
      },
      files: {
        'fullstack/frontend/package.json': { dependencies: { react: '19' } },
        'fullstack/backend/package.json': { dependencies: { express: '5', mongoose: '8', react: '19' } },
        'ml/requirements.txt': 'torch\nfastapi',
      },
      languages: { ml: { Python: 5000 } },
    });
    setGitHubFetch(fetch);

    const result = await analyzeUser(id);
    // 104 eligible repos exceed the 100-repo analysis cap → honestly reported as PARTIAL.
    assert.equal(result.scanStatus, 'PARTIAL');
    assert.ok(result.scanNotes.some((n) => n.includes('limited to the 100')));
    assert.equal(result.totalPublicRepos, 106, 'pagination fetched page 2');
    assert.ok(fetch.calls.some((c) => c.url.includes('page=2')));
    assert.equal(result.forkCount, 1);
    assert.equal(result.emptyRepoCount, 2, 'size 0 and 409-empty repos');
    const counts = Object.fromEntries(result.technologyCounts.map((t) => [t.technology, t.count]));
    assert.equal(counts.react, 1, 'react found in two manifests of one repo counts once');
    assert.equal(counts.docker, 1);
    assert.equal(counts.nodejs, 1);
    assert.equal(counts.pytorch, 1);
    assert.equal(counts.python, 1);
    const fullstack = result.repositories.find((r) => r.name === 'fullstack');
    assert.ok(fullstack.evidence.some((e) => e.file === 'backend/package.json' && e.technology === 'express'));
    assert.ok(!fetch.calls.some((c) => /readme/i.test(c.url)), 'README never fetched');
  });

  test('a failing repository yields a PARTIAL scan, not a failure', async () => {
    const { id } = await verifiedUser();
    setGitHubFetch(fixtureGitHub({ repos: [repo(1, 'good'), repo(2, 'bad')], failRepo: 'bad' }));
    const result = await analyzeUser(id);
    assert.equal(result.scanStatus, 'PARTIAL');
    assert.equal(result.repositories.find((r) => r.name === 'bad').analysisError.includes('analysis error'), true);
    assert.equal(result.technologyCounts.find((t) => t.technology === 'javascript').count, 1);
  });

  test('rate limit mid-scan → PARTIAL with reset time; listing failure → FAILED', async () => {
    const { id } = await verifiedUser();
    setGitHubFetch(fixtureGitHub({ repos: [repo(1, 'a'), repo(2, 'b'), repo(3, 'c'), repo(4, 'd')], rateLimitAfter: 3 }));
    const partial = await analyzeUser(id);
    assert.equal(partial.scanStatus, 'PARTIAL');
    assert.ok(partial.rateLimitResetAt);
    assert.equal(partial.totalPublicRepos, 4);

    setGitHubFetch(mockFetch(() => ({ status: 403, headers: { 'x-ratelimit-remaining': '0' }, body: {} })));
    const failed = await analyzeUser(id);
    assert.equal(failed.scanStatus, 'FAILED');
  });

  test('genuinely empty account → COMPLETE with zero counts (distinct from failure)', async () => {
    const { id } = await verifiedUser();
    setGitHubFetch(fixtureGitHub({ repos: [] }));
    const result = await analyzeUser(id);
    assert.equal(result.scanStatus, 'COMPLETE');
    assert.equal(result.eligibleRepoCount, 0);
    assert.deepEqual(result.technologyCounts, []);
  });

  test('manual refresh is rate-limited', async () => {
    const { id, token } = await verifiedUser();
    await GitHubAnalytics.create({ user: id, scanStatus: 'COMPLETE' });
    const first = await as(token).post('/api/v1/github/analytics/refresh');
    assert.equal(first.status, 200);
    await GitHubAnalytics.updateOne({ user: id }, { $set: { scanStatus: 'COMPLETE' } });
    const second = await as(token).post('/api/v1/github/analytics/refresh');
    assert.equal(second.status, 429);
  });
});

describe('GitHub OAuth verification', () => {
  async function startFlow(token) {
    const res = await as(token).post('/api/v1/github/oauth/start').send({ platform: 'web' });
    assert.equal(res.status, 200);
    const url = new URL(res.body.data.authorizeUrl);
    assert.equal(url.hostname, 'github.com');
    assert.equal(url.searchParams.get('scope'), null, 'no scopes requested (public data only)');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    return url.searchParams.get('state');
  }

  function oauthFetch(login, id = 777) {
    return mockFetch((url) => {
      if (url.startsWith('https://github.com/login/oauth/access_token')) return { body: { access_token: 'gho_test' } };
      if (url === 'https://api.github.com/user') return { body: { id, login, html_url: `https://github.com/${login}`, avatar_url: 'https://avatars.githubusercontent.com/u/1' } };
      if (url.includes('/applications/')) return { status: 204 };
      if (url.includes('/users/')) return { body: [] };
      return null;
    });
  }

  test('successful verification stores stable id and redirects without tokens', async () => {
    const { token, user } = await registerUser({ githubUrl: 'https://github.com/Real-Dev' });
    const state = await startFlow(token);
    const fetch = oauthFetch('real-dev', 9001);
    setGitHubFetch(fetch);
    const cb = await request(app).get(`/api/v1/github/oauth/callback?code=abc&state=${state}`);
    assert.equal(cb.status, 303);
    assert.equal(cb.headers.location, 'http://localhost:5173/verify-github?result=verified');
    assert.ok(!cb.headers.location.includes('gho_'), 'token never in redirect');
    const saved = await User.findById(user.id).lean();
    assert.equal(saved.github.verificationStatus, 'VERIFIED');
    assert.equal(saved.github.accountId, 9001);
    assert.equal(saved.status, 'ACTIVE');
    assert.equal(JSON.stringify(saved).includes('gho_test'), false, 'access token not stored');
    assert.ok(fetch.calls.some((c) => c.url.includes('/applications/') && c.init.method === 'DELETE'), 'token revoked');
  });

  test('state is single-use and must exist', async () => {
    const { token } = await registerUser({ githubUrl: 'https://github.com/someone' });
    const state = await startFlow(token);
    setGitHubFetch(oauthFetch('someone'));
    const forged = await request(app).get('/api/v1/github/oauth/callback?code=abc&state=forged');
    assert.match(forged.headers.location, /result=invalid_state/);
    await request(app).get(`/api/v1/github/oauth/callback?code=abc&state=${state}`);
    const replay = await request(app).get(`/api/v1/github/oauth/callback?code=abc&state=${state}`);
    assert.match(replay.headers.location, /result=invalid_state/);
    assert.equal(await OAuthState.countDocuments({ usedAt: null }), 0);
  });

  test('account mismatch is detected and not verified', async () => {
    const { token, user } = await registerUser({ githubUrl: 'https://github.com/claimed-user' });
    const state = await startFlow(token);
    setGitHubFetch(oauthFetch('someone-else'));
    const cb = await request(app).get(`/api/v1/github/oauth/callback?code=abc&state=${state}`);
    assert.match(cb.headers.location, /result=mismatch/);
    const saved = await User.findById(user.id).lean();
    assert.equal(saved.github.verificationStatus, 'MISMATCH');
    assert.equal(saved.github.accountId, undefined);
    assert.equal(saved.github.lastAttemptUsername, 'someone-else');
  });

  test('one GitHub account cannot be linked to two users', async () => {
    const first = await registerUser({ githubUrl: 'https://github.com/shared' });
    setGitHubFetch(oauthFetch('shared', 555));
    let state = await startFlow(first.token);
    await request(app).get(`/api/v1/github/oauth/callback?code=a&state=${state}`);

    const second = await registerUser({ githubUrl: 'https://github.com/shared' });
    state = await startFlow(second.token);
    const cb = await request(app).get(`/api/v1/github/oauth/callback?code=b&state=${state}`);
    assert.match(cb.headers.location, /result=already_linked/);
    const saved = await User.findById(second.user.id).lean();
    assert.notEqual(saved.github.verificationStatus, 'VERIFIED');
  });

  test('native platform redirects to the app deep link', async () => {
    const { token } = await registerUser({ githubUrl: 'https://github.com/mobile-dev' });
    const res = await as(token).post('/api/v1/github/oauth/start').send({ platform: 'native' });
    const state = new URL(res.body.data.authorizeUrl).searchParams.get('state');
    setGitHubFetch(oauthFetch('mobile-dev'));
    const cb = await request(app).get(`/api/v1/github/oauth/callback?code=abc&state=${state}`);
    assert.equal(cb.headers.location, 'teamupai://oauth/github?result=verified');
  });
});
