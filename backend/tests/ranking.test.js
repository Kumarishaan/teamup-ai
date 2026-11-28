import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { scoreCandidates, DEFAULT_CONFIG } from '../src/modules/ranking/ranking.score.js';

const repo = (name, technologies, eligible = true) => ({ name, url: `https://github.com/x/${name}`, eligible, technologies });
const cand = (id, repos, platform = 0, scanStatus = 'COMPLETE') => ({
  id,
  fullName: `Cand ${id}`,
  analytics: { scanStatus, repositories: repos },
  platformProjectCount: platform,
});

describe('scoreCandidates (pure)', () => {
  test('applies 60/40 weights with fixed caps', () => {
    const { candidates } = scoreCandidates(
      [cand('a', Array.from({ length: 5 }, (_, i) => repo(`r${i}`, ['react'])), 1), cand('b', [repo('x', ['react'])], 5)],
      ['react'],
    );
    const a = candidates.find((c) => c.candidateId === 'a');
    const b = candidates.find((c) => c.candidateId === 'b');
    assert.equal(a.githubScore, 50); // 5/10
    assert.equal(a.platformScore, 20); // 1/5
    assert.equal(a.finalScore, 0.6 * 50 + 0.4 * 20);
    assert.equal(b.githubScore, 10);
    assert.equal(b.platformScore, 100);
    assert.equal(b.finalScore, 46);
    assert.equal(candidates[0].candidateId, 'b');
    assert.match(a.explanation, /5 eligible GitHub repositories use React/);
  });

  test('caps limit repository-count manipulation', () => {
    const { candidates } = scoreCandidates(
      [cand('spam', Array.from({ length: 200 }, (_, i) => repo(`r${i}`, ['react'])), 1), cand('ten', Array.from({ length: 10 }, (_, i) => repo(`r${i}`, ['react'])), 1)],
      ['react'],
    );
    assert.equal(candidates[0].githubScore, 100);
    assert.equal(candidates[1].githubScore, 100);
    assert.equal(candidates[0].candidateId, 'spam', 'raw count only breaks exact ties');
  });

  test('multiple technologies: a repository is counted once; coverage scales the score', () => {
    const { candidates } = scoreCandidates(
      [
        cand('both', [repo('full', ['react', 'nodejs'])]),
        cand('one', [repo('a', ['react']), repo('b', ['react'])]),
      ],
      ['react', 'nodejs'],
    );
    const both = candidates.find((c) => c.candidateId === 'both');
    const one = candidates.find((c) => c.candidateId === 'one');
    assert.equal(both.relevantRepoCount, 1, 'repo with both techs counted once');
    assert.equal(both.technologyCoverage, 1);
    assert.equal(both.githubScore, 10);
    assert.equal(one.relevantRepoCount, 2);
    assert.equal(one.technologyCoverage, 0.5);
    assert.equal(one.githubScore, 10); // 20 × 0.5
  });

  test('ineligible (fork/empty) repositories never count', () => {
    const { candidates } = scoreCandidates([cand('f', [repo('fork', ['react'], false)])], ['react']);
    assert.equal(candidates[0].relevantRepoCount, 0);
  });

  test('platform weight redistributed when every candidate has zero platform projects', () => {
    const { candidates, weights } = scoreCandidates([cand('a', [repo('r', ['react'])]), cand('b', [])], ['react']);
    assert.equal(weights.github, 1);
    assert.equal(weights.platform, 0);
    assert.equal(candidates[0].finalScore, 10);
    assert.match(candidates[0].explanation, /redistributed/);
  });

  test('GitHub weight redistributed only when GitHub evidence is genuinely zero for all', () => {
    const genuine = scoreCandidates([cand('a', [], 2), cand('b', [], 1)], ['react']);
    assert.equal(genuine.weights.platform, 1);
    assert.equal(genuine.candidates[0].finalScore, 40);

    const unavailable = scoreCandidates([cand('a', [], 2, 'FAILED'), cand('b', [], 1)], ['react']);
    assert.equal(unavailable.weights.platform, DEFAULT_CONFIG.platformWeight, 'unavailable evidence is not "zero"');
    assert.equal(unavailable.candidates[0].githubEvidenceStatus, 'UNAVAILABLE');
    assert.match(unavailable.candidates[0].explanation, /not available/);
  });

  test('new platform users (no projects anywhere) score 0 without errors', () => {
    const { candidates } = scoreCandidates([cand('new', [], 0, 'NEVER')], ['python']);
    assert.equal(candidates[0].finalScore, 0);
  });

  test('ties are broken deterministically by id', () => {
    const run = () => scoreCandidates([cand('b', [repo('r', ['react'])]), cand('a', [repo('r', ['react'])])], ['react']).candidates.map((c) => c.candidateId);
    assert.deepEqual(run(), ['a', 'b']);
    assert.deepEqual(run(), ['a', 'b']);
  });
});

describe('rankCandidates / recommendTeam (database)', () => {
  before(startDb);
  after(stopDb);
  beforeEach(clearDb);

  test('filters: excludes viewer, team members and unavailable students; includes declared-skill matches', async () => {
    const viewer = await createStudent({ name: 'Viewer', repos: [{ name: 'v', technologies: ['react'] }] });
    const strong = await createStudent({ name: 'Strong', repos: [{ name: 'a', technologies: ['react'] }, { name: 'b', technologies: ['react'] }] });
    await createStudent({ name: 'Busy', availability: 'UNAVAILABLE', repos: [{ name: 'a', technologies: ['react'] }] });
    const declared = await createStudent({ name: 'Declared', skills: ['react'], repos: [] });
    await createStudent({ name: 'Unrelated', skills: ['java'], repos: [{ name: 'j', technologies: ['java'] }] });

    const res = await as(viewer.token).get('/api/v1/ai/rank?technologies=React.js');
    assert.equal(res.status, 200);
    const names = res.body.data.candidates.map((c) => c.candidateName);
    assert.deepEqual(names, ['Strong', 'Declared']);
    assert.equal(res.body.data.candidates[0].candidateId, strong.id);
    assert.equal(res.body.data.candidates[1].candidateId, declared.id);
    assert.equal(res.body.data.candidates[1].relevantRepoCount, 0, 'self-declared skill is a filter, not a score');

    const team = (await as(viewer.token).post('/api/v1/teams').send(teamPayload())).body.data;
    const inv = await as(viewer.token).post('/api/v1/invitations').send({ teamId: team.id, receiverId: strong.id });
    await as(strong.token).post(`/api/v1/invitations/${inv.body.data.id}/respond`).send({ action: 'accept' });
    const withTeam = await as(viewer.token).get(`/api/v1/ai/rank?technologies=react&teamId=${team.id}`);
    assert.ok(!withTeam.body.data.candidates.some((c) => c.candidateId === strong.id), 'existing members excluded');
  });

  test('different students are assigned to different roles; team capacity respected', async () => {
    const viewer = await createStudent();
    await createStudent({ name: 'Full', repos: [{ name: 'f', technologies: ['react', 'nodejs'] }, { name: 'g', technologies: ['react', 'nodejs'] }] });
    await createStudent({ name: 'Front', repos: [{ name: 'a', technologies: ['react'] }] });
    await createStudent({ name: 'Back', repos: [{ name: 'b', technologies: ['nodejs'] }] });
    const { recommendTeam } = await import('../src/modules/ranking/ranking.service.js');
    const result = await recommendTeam({
      viewerId: viewer.id,
      roles: [
        { role: 'Frontend', technologies: ['react'], count: 2 },
        { role: 'Backend', technologies: ['nodejs'], count: 1 },
      ],
    });
    const front = result.roles[0].picks.map((p) => p.candidateName);
    const back = result.roles[1].picks.map((p) => p.candidateName);
    assert.deepEqual(front, ['Full', 'Front']);
    assert.deepEqual(back, ['Back'], 'Full already assigned, so Back is chosen');

    const team = (await as(viewer.token).post('/api/v1/teams').send(teamPayload({ maxSize: 2 }))).body.data;
    const capped = await recommendTeam({ viewerId: viewer.id, teamId: team.id, roles: [{ role: 'Frontend', technologies: ['react'], count: 3 }] });
    assert.equal(capped.roles[0].picks.length, 1, 'only one open position');
    assert.ok(capped.warnings.length > 0);
  });
});
