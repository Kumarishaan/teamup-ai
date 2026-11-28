import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, as, clearDb, createStudent, startDb, stopDb } from './helpers.js';
import { DEMO_LOGIN, removeDemoData, seedDemoData } from '../src/seed/demoData.js';
import { StudentProfile, User } from '../src/models/index.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);

describe('Search Users', () => {
  test('search by name, GitHub username, skill and detected technology; filters; excludes self and private data', async () => {
    const me = await createStudent({ name: 'Me Myself' });
    const ana = await createStudent({ name: 'Ana Lovelace', skills: ['react', 'design'], repos: [{ name: 'x', technologies: ['react', 'tailwind'] }] });
    await createStudent({ name: 'Bob Builder', skills: ['java'], availability: 'LIMITED', repos: [{ name: 'y', technologies: ['java', 'springboot'] }] });
    await createStudent({ name: 'Hidden Unverified', verified: false });
    await StudentProfile.updateOne({ user: ana.id }, { $set: { college: 'Stanford Demo', interests: ['fintech'] } });

    const all = await as(me.token).get('/api/v1/users');
    const names = all.body.data.map((s) => s.fullName).sort();
    assert.deepEqual(names, ['Ana Lovelace', 'Bob Builder'], 'self and unverified excluded');
    const card = all.body.data.find((s) => s.fullName === 'Ana Lovelace');
    assert.equal(card.email, undefined);
    assert.equal(JSON.stringify(all.body).includes('passwordHash'), false);
    assert.equal(card.github.verified, true);
    assert.equal(card.githubSummary.eligibleRepoCount, 1);
    assert.deepEqual(card.githubSummary.technologies.map((t) => t.technology).sort(), ['react', 'tailwind']);

    const q = async (qs) => (await as(me.token).get(`/api/v1/users?${qs}`)).body.data.map((s) => s.fullName);
    assert.deepEqual(await q('q=lovelace'), ['Ana Lovelace']);
    assert.deepEqual(await q(`q=${ana.username}`), ['Ana Lovelace']);
    assert.deepEqual(await q('q=Spring%20Boot'), ['Bob Builder']);
    assert.deepEqual(await q('skills=design'), ['Ana Lovelace']);
    assert.deepEqual(await q('technologies=springboot'), ['Bob Builder']);
    assert.deepEqual(await q('college=stanford'), ['Ana Lovelace']);
    assert.deepEqual(await q('availability=LIMITED'), ['Bob Builder']);
    assert.deepEqual(await q('interests=fintech'), ['Ana Lovelace']);
    assert.deepEqual(await q('q=.*'), [], 'regex input is escaped');

    const profile = await as(me.token).get(`/api/v1/users/${ana.id}`);
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.githubAnalytics.repositories[0].name, 'x');
    assert.deepEqual(profile.body.data.completedProjects, []);
  });

  test('dashboard summary reflects real data', async () => {
    const me = await createStudent();
    const res = await as(me.token).get('/api/v1/dashboard/summary');
    assert.deepEqual(
      { active: res.body.data.activeTeams, pending: res.body.data.pendingInvitations, completed: res.body.data.completedProjects },
      { active: 0, pending: 0, completed: 0 },
    );
  });
});

describe('synthetic demo dataset', () => {
  test('seeds labelled data, demo login works, AI ranking uses it, reset removes only synthetic records', async () => {
    const real = await createStudent({ name: 'Real Person' });
    const result = await seedDemoData({ bcryptRounds: 4 });
    assert.ok(result.users >= 10);

    const login = await request(app).post('/api/v1/auth/login').set('X-Client-Platform', 'native').send(DEMO_LOGIN);
    assert.equal(login.status, 200);
    const token = login.body.data.session.token;
    const dash = await as(token).get('/api/v1/dashboard/summary');
    assert.equal(dash.body.data.completedProjects, 1);
    assert.equal(dash.body.data.pendingInvitations, 2);

    const users = await as(token).get('/api/v1/users?limit=50');
    const demo = users.body.data.filter((u) => u.isSynthetic);
    assert.ok(demo.length >= 10);
    assert.ok(demo.every((u) => u.githubSummary.dataSource === 'SYNTHETIC'));
    assert.ok(!JSON.stringify(users.body).includes('https://github.com/demo-'), 'no fake links to real GitHub');

    const ranked = await as(token).get('/api/v1/ai/rank?technologies=react');
    assert.equal(ranked.body.data.candidates[0].candidateName, 'Priya Raman');
    assert.ok(ranked.body.data.candidates.every((c) => c.candidateName !== 'Arjun Patel'), 'unavailable student filtered');

    await removeDemoData();
    assert.equal(await User.countDocuments({ isSynthetic: true }), 0);
    assert.ok(await User.exists({ _id: real.id }), 'real users untouched');
  });
});
