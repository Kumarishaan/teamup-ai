process.env.NODE_ENV = 'test';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

const { createApp } = await import('../src/app.js');
const app = createApp();

test('GET /api/v1/health returns the standard success envelope', async () => {
  const res = await request(app).get('/api/v1/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.service, 'teamup-ai-api');
  // No database connection in unit tests.
  assert.equal(res.body.data.database, 'disconnected');
  assert.equal(res.body.data.status, 'degraded');
});

test('unknown routes return a 404 error envelope', async () => {
  const res = await request(app).get('/api/v1/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('malformed JSON returns 400 BAD_REQUEST', async () => {
  const res = await request(app)
    .post('/api/v1/health')
    .set('Content-Type', 'application/json')
    .send('{"bad json');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'BAD_REQUEST');
});

test('CORS allows configured origins and rejects others', async () => {
  const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
  assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5173');

  const blocked = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'FORBIDDEN');
});
