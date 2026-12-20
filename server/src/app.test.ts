import test from 'node:test';
import assert from 'node:assert/strict';

import { buildApp } from './app.js';
import type { TokenVerifier } from './auth.js';
import type { SyncStore } from './store.js';

class MemorySyncStore implements SyncStore {
  private readonly items = new Map<string, unknown>();

  async get(userId: string, key: string): Promise<unknown | null> {
    return this.items.get(`${userId}:${key}`) ?? null;
  }

  async set(userId: string, key: string, value: unknown): Promise<void> {
    this.items.set(`${userId}:${key}`, value);
  }

  async delete(userId: string, key: string): Promise<void> {
    this.items.delete(`${userId}:${key}`);
  }

  async close(): Promise<void> {}
}

const tokens: Record<string, string> = {
  'alice-token': 'alice',
  'bob-token': 'bob',
};

const verifier: TokenVerifier = {
  async verify(token: string) {
    const sub = tokens[token];
    if (!sub) throw new Error('invalid token');
    return { sub };
  },
};

function makeApp() {
  return buildApp({ verifier, store: new MemorySyncStore(), logger: false });
}

test('healthz is public', async () => {
  const app = makeApp();
  const response = await app.inject({ method: 'GET', url: '/healthz' });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: 'ok' });
  await app.close();
});

test('dawarich key endpoints require a valid bearer token', async () => {
  const app = makeApp();

  const missing = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
  });
  assert.equal(missing.statusCode, 401);
  assert.equal(missing.headers['www-authenticate'], 'Bearer');

  const bad = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
    headers: { authorization: 'Bearer not-a-token' },
  });
  assert.equal(bad.statusCode, 401);

  await app.close();
});

test('stores, returns and deletes a Dawarich API key per user', async () => {
  const app = makeApp();
  const headers = { authorization: 'Bearer alice-token' };

  const empty = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
    headers,
  });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(empty.json(), { apiKey: null });
  assert.equal(empty.headers['cache-control'], 'no-store');

  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/sync/dawarich-api-key',
    headers,
    payload: { apiKey: '  dawarich-secret  ' },
  });
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(saved.json(), { apiKey: 'dawarich-secret' });
  assert.equal(saved.headers['cache-control'], 'no-store');

  const fetched = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
    headers,
  });
  assert.deepEqual(fetched.json(), { apiKey: 'dawarich-secret' });

  // Another user's key is separate.
  const bob = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
    headers: { authorization: 'Bearer bob-token' },
  });
  assert.deepEqual(bob.json(), { apiKey: null });

  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/v1/sync/dawarich-api-key',
    headers,
  });
  assert.equal(removed.statusCode, 204);

  const afterDelete = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/dawarich-api-key',
    headers,
  });
  assert.deepEqual(afterDelete.json(), { apiKey: null });

  await app.close();
});

test('rejects a malformed key payload', async () => {
  const app = makeApp();
  const headers = { authorization: 'Bearer alice-token' };

  for (const payload of [
    {},
    { apiKey: '' },
    { apiKey: '   ' },
    { apiKey: 123 },
  ]) {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/sync/dawarich-api-key',
      headers,
      payload,
    });
    assert.equal(response.statusCode, 400);
  }

  await app.close();
});
