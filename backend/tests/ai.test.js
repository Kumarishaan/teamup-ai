/** AI agent tests with a MOCKED LLM client (no Gemini calls). */
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { as, clearDb, createStudent, startDb, stopDb, teamPayload } from './helpers.js';
import { env } from '../src/config/env.js';
import { Invitation } from '../src/models/index.js';
import { setLlmClient, LlmError } from '../src/modules/ai/ai.gemini.js';
import { parseRolesFromGoal } from '../src/modules/ai/ai.agent.js';

before(startDb);
after(stopDb);
beforeEach(clearDb);
afterEach(() => {
  setLlmClient(null);
  env.ai.geminiApiKey = '';
});

/** Scripted model: each call returns the next step; steps may be functions of the conversation. */
function scriptedLlm(steps) {
  const seen = [];
  setLlmClient(async (req) => {
    seen.push(req);
    const step = steps[Math.min(seen.length - 1, steps.length - 1)];
    const value = typeof step === 'function' ? step(req) : step;
    if (value instanceof Error) throw value;
    return { role: 'model', parts: value };
  });
  env.ai.geminiApiKey = 'test-key';
  return seen;
}

async function world() {
  const leader = await createStudent({ name: 'Lead Person' });
  const r1 = await createStudent({ name: 'React Ace', repos: [{ name: 'a', technologies: ['react'] }, { name: 'b', technologies: ['react'] }] });
  const r2 = await createStudent({ name: 'React Two', repos: [{ name: 'c', technologies: ['react'] }] });
  const n1 = await createStudent({ name: 'Node Pro', skills: ['nodejs'], repos: [{ name: 'api', technologies: ['nodejs', 'express'] }] });
  const team = (await as(leader.token).post('/api/v1/teams').send(teamPayload({ maxSize: 4 }))).body.data;
  return { leader, r1, r2, n1, team };
}

const lastToolResponse = (req) => req.contents.at(-1).parts[0].functionResponse.response;

describe('agent with tool calling', () => {
  test('calls tools, returns real candidates, AI drafts, and drops invented candidate ids', async () => {
    const { leader, r1, n1, team } = await world();
    const seen = scriptedLlm([
      [{ functionCall: { name: 'recommendTeam', args: { teamId: team.id, roles: [{ role: 'Frontend', technologies: ['react'], count: 2 }, { role: 'Backend', technologies: ['nodejs'], count: 1 }] } } }],
      (req) => {
        const roles = lastToolResponse(req).roles;
        const first = roles[0].picks[0].candidateId;
        return [
          { functionCall: { name: 'draftInvitation', args: { candidateId: first, role: 'Frontend', message: 'Hey! Your React repos look great — join FinFlow?' } } },
          { functionCall: { name: 'draftInvitation', args: { candidateId: '000000000000000000000000', role: 'Fake', message: 'invented' } } },
        ];
      },
      [{ text: JSON.stringify({ summary: 'Found a React pair and a Node dev.', roleSplit: [{ role: 'Frontend', candidateId: r1.id, reason: 'most React repos' }, { role: 'Ghost', candidateId: 'ffffffffffffffffffffffff', reason: 'invented' }], nextSteps: ['Approve invites'] }) }],
    ]);

    const res = await as(leader.token).post('/api/v1/ai/assist').send({ goal: 'Find two React devs and one Node.js developer for my fintech hack', teamId: team.id });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const d = res.body.data;
    assert.equal(d.mode, 'AGENT');
    assert.equal(d.message, 'Found a React pair and a Node dev.');
    assert.deepEqual(d.recommendations[0].picks.map((p) => p.candidateName), ['React Ace', 'React Two']);
    assert.deepEqual(d.recommendations[1].picks.map((p) => p.candidateId), [n1.id]);
    assert.equal(d.recommendations[0].picks[0].finalScore > 0, true, 'scores come from the ranking service');
    assert.equal(d.drafts.find((x) => x.candidateId === r1.id).generatedBy, 'AI');
    assert.ok(d.drafts.every((x) => x.candidateId !== '000000000000000000000000'));
    assert.equal(d.drafts.length, 3, 'missing drafts filled with templates');
    assert.deepEqual(d.roleSplit.map((r) => r.candidateId), [r1.id], 'invented candidate in roleSplit discarded');
    assert.deepEqual(d.toolTrace.map((t) => t.tool), ['recommendTeam', 'draftInvitation', 'draftInvitation']);
    assert.equal(d.toolTrace[2].ok, false, 'draft for unknown candidate rejected');

    // Gemini credentials/tool declarations never leave the server; prompt marks tool data as untrusted.
    assert.match(seen[0].systemInstruction, /untrusted DATA/);
    assert.equal(JSON.stringify(res.body).includes('test-key'), false);

    // Nothing was sent automatically.
    assert.equal(await Invitation.countDocuments({}), 0);
  });

  test('tool-call budget is enforced', async () => {
    const { leader } = await world();
    let calls = 0;
    scriptedLlm([
      () => {
        calls += 1;
        return calls > 20
          ? [{ text: '{"summary":"done"}' }]
          : [{ functionCall: { name: 'getCurrentUser', args: {} } }];
      },
    ]);
    const res = await as(leader.token).post('/api/v1/ai/assist').send({ goal: 'loop forever please' });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.toolTrace.length <= env.ai.maxToolCalls);
  });

  test('LLM failure falls back to the deterministic planner', async () => {
    const { leader, team } = await world();
    scriptedLlm([new LlmError('quota exceeded', 429)]);
    const res = await as(leader.token).post('/api/v1/ai/assist').send({ goal: 'I need two React developers', teamId: team.id });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.mode, 'FALLBACK');
    assert.ok(res.body.data.warnings.some((w) => w.includes('unavailable')));
    assert.equal(res.body.data.recommendations[0].picks.length, 2);
  });

  test('no Gemini key → fallback; empty candidate pool handled gracefully', async () => {
    const leader = await createStudent();
    const res = await as(leader.token).post('/api/v1/ai/assist').send({ goal: 'Recommend the best PyTorch developer' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.mode, 'FALLBACK');
    assert.equal(res.body.data.recommendations[0].picks.length, 0);
    assert.match(res.body.data.message, /could not find/i);
  });

  test('"help me complete my current team" uses the team’s required skills', async () => {
    const { leader, team } = await world();
    const res = await as(leader.token).post('/api/v1/ai/assist').send({ goal: 'Help me complete my current team', teamId: team.id });
    const roles = res.body.data.recommendations.map((r) => r.role);
    assert.deepEqual(roles, ['React Developer', 'Node.js Developer']);
  });

  test('cannot use a team the user does not belong to', async () => {
    const { team } = await world();
    const stranger = await createStudent();
    const res = await as(stranger.token).post('/api/v1/ai/assist').send({ goal: 'react devs', teamId: team.id });
    assert.equal(res.status, 403);
  });

  test('goal parser extracts counts and technologies', () => {
    const roles = parseRolesFromGoal('Find me two React developers and one Node.js developer for my fintech hackathon');
    assert.deepEqual(roles.map((r) => [r.technologies, r.count]), [[['react'], 2], [['nodejs'], 1]]);
  });
});

describe('approval endpoint (human-in-the-loop)', () => {
  test('sends only approved invitations with server-side validation and reports per-item results', async () => {
    const { leader, r1, n1, team } = await world();
    const outsider = await createStudent();
    const res = await as(leader.token)
      .post('/api/v1/ai/approve')
      .send({
        teamId: team.id,
        invitations: [
          { candidateId: r1.id, role: 'Frontend', message: 'Edited by me: join us!' },
          { candidateId: n1.id, role: 'Backend', message: 'Join us too' },
          { candidateId: r1.id, role: 'Frontend', message: 'duplicate' },
        ],
      });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.sent, 2);
    assert.equal(res.body.data.results[2].code, 'DUPLICATE_REQUEST');
    const inv = await Invitation.findOne({ receiver: r1.id }).lean();
    assert.equal(inv.message, 'Edited by me: join us!');
    assert.equal(inv.source, 'AI_ASSISTANT');

    const notLeader = await as(outsider.token).post('/api/v1/ai/approve').send({ teamId: team.id, invitations: [{ candidateId: r1.id, role: 'x', message: 'y' }] });
    assert.equal(notLeader.body.data.sent, 0);
    assert.equal(notLeader.body.data.results[0].code, 'FORBIDDEN');
  });
});
