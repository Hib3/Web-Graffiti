import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForArtifact } from './wait-pages-artifact.mjs';

const name = 'github-pages-2';
const current = { id: 12, name, expired: false, size_in_bytes: 4096 };
const response = (artifacts) => ({ ok: true, json: async () => ({ artifacts }) });
const options = (fetcher, waits = []) => ({
  url: 'https://example.invalid/artifacts', token: 'synthetic',
  id: '12', name, delays: [0, 2, 4], fetcher,
  pause: async (delay) => { waits.push(delay); },
});

test('waits for the current artifact across delay and a transient API error', async () => {
  const replies = [response([{ ...current, name: 'github-pages-1' }]), { status: 503 }, response([current])];
  const waits = [];
  assert.equal(await waitForArtifact(options(async () => replies.shift(), waits)), current);
  assert.deepEqual(waits, [2, 4]);
});
test('fails closed if a different, duplicate or expired artifact has the expected name', async () => {
  for (const artifacts of [[{ ...current, id: 11 }], [current, current], [{ ...current, expired: true }]]) {
    await assert.rejects(waitForArtifact(options(async () => response(artifacts))), /Pages artifact/);
  }
});
test('does not retry a permission error', async () => {
  const waits = [];
  await assert.rejects(waitForArtifact(options(async () => ({ status: 403, ok: false }), waits)), /HTTP 403/);
  assert.deepEqual(waits, []);
});
test('reports missing artifacts after bounded retries', async () => {
  let calls = 0;
  await assert.rejects(waitForArtifact(options(async () => { calls++; return response([]); })), /retry limit/);
  assert.equal(calls, 3);
});
