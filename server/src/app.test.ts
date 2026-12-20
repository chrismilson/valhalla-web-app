import test from 'node:test';
import assert from 'node:assert/strict';

import { buildApp } from './app.js';
import type { TokenVerifier } from './auth.js';
import type { SyncHistoryEntry, SyncStore } from './store.js';

class MemorySyncStore implements SyncStore {
  private readonly items = new Map<string, unknown>();
  private readonly history = new Map<string, SyncHistoryEntry[]>();
  private nextHistoryId = 1;

  async get(userId: string, key: string): Promise<unknown | null> {
    return this.items.get(`${userId}:${key}`) ?? null;
  }

  async set(userId: string, key: string, value: unknown): Promise<void> {
    this.items.set(`${userId}:${key}`, value);
  }

  async delete(userId: string, key: string): Promise<void> {
    this.items.delete(`${userId}:${key}`);
  }

  async setWithHistory(
    userId: string,
    key: string,
    value: unknown,
    retentionDays: number
  ): Promise<void> {
    await this.set(userId, key, value);
    const mapKey = `${userId}:${key}`;
    const cutoff = Date.now() - retentionDays * 86_400_000;
    const entries = (this.history.get(mapKey) ?? []).filter(
      (entry) => Date.parse(entry.createdAt) >= cutoff
    );
    entries.push({
      id: String(this.nextHistoryId++),
      value,
      createdAt: new Date().toISOString(),
    });
    this.history.set(mapKey, entries);
  }

  async listHistory(
    userId: string,
    key: string,
    limit: number,
    retentionDays: number
  ): Promise<SyncHistoryEntry[]> {
    const cutoff = Date.now() - retentionDays * 86_400_000;
    const entries = (this.history.get(`${userId}:${key}`) ?? []).filter(
      (entry) => Date.parse(entry.createdAt) >= cutoff
    );
    return [...entries].reverse().slice(0, limit);
  }

  async getHistory(
    userId: string,
    key: string,
    historyId: string
  ): Promise<SyncHistoryEntry | null> {
    const entries = this.history.get(`${userId}:${key}`) ?? [];
    return entries.find((entry) => entry.id === historyId) ?? null;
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

test('stores, returns and deletes pinned location lists per user', async () => {
  const app = makeApp();
  const headers = { authorization: 'Bearer alice-token' };
  const lists = [
    {
      id: 'list-1',
      name: 'Favourites',
      icon: '⭐',
      locations: [
        {
          id: 'loc-1',
          name: 'Sydney Opera House',
          notes: 'Best at sunset',
          lng: 151.2153,
          lat: -33.8568,
        },
      ],
    },
  ];

  const empty = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(empty.json(), { lists: null });
  assert.equal(empty.headers['cache-control'], 'no-store');

  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/sync/pinned-lists',
    headers,
    payload: { lists },
  });
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(saved.json(), { lists });
  assert.equal(saved.headers['cache-control'], 'no-store');

  const fetched = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.deepEqual(fetched.json(), { lists });

  const bob = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers: { authorization: 'Bearer bob-token' },
  });
  assert.deepEqual(bob.json(), { lists: null });

  // An explicit empty document is distinct from "never synced".
  const cleared = await app.inject({
    method: 'PUT',
    url: '/api/v1/sync/pinned-lists',
    headers,
    payload: { lists: [] },
  });
  assert.equal(cleared.statusCode, 200);
  const fetchedCleared = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.deepEqual(fetchedCleared.json(), { lists: [] });

  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.equal(removed.statusCode, 204);

  const afterDelete = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.deepEqual(afterDelete.json(), { lists: null });

  await app.close();
});

test('keeps pinned list history and restores a previous version', async () => {
  const app = makeApp();
  const headers = { authorization: 'Bearer alice-token' };
  const firstLists = [
    {
      id: 'list-1',
      name: 'Favourites',
      icon: '⭐',
      locations: [
        {
          id: 'loc-1',
          name: 'Sydney Opera House',
          notes: 'Best at sunset',
          lng: 151.2153,
          lat: -33.8568,
        },
      ],
    },
  ];

  const firstSave = await app.inject({
    method: 'PUT',
    url: '/api/v1/sync/pinned-lists',
    headers,
    payload: { lists: firstLists },
  });
  assert.equal(firstSave.statusCode, 200);

  const cleared = await app.inject({
    method: 'PUT',
    url: '/api/v1/sync/pinned-lists',
    headers,
    payload: { lists: [] },
  });
  assert.equal(cleared.statusCode, 200);

  const history = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists/history',
    headers,
  });
  assert.equal(history.statusCode, 200);
  const versions = history.json().versions as {
    id: string;
    createdAt: string;
    lists: unknown[];
  }[];
  assert.equal(versions.length, 2);
  assert.deepEqual(versions[0]?.lists, []);
  assert.deepEqual(versions[1]?.lists, firstLists);
  assert.equal(typeof versions[0]?.createdAt, 'string');

  const restore = await app.inject({
    method: 'POST',
    url: '/api/v1/sync/pinned-lists/restore',
    headers,
    payload: { versionId: versions[1]!.id },
  });
  assert.equal(restore.statusCode, 200);
  assert.deepEqual(restore.json(), { lists: firstLists });

  const current = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
    headers,
  });
  assert.deepEqual(current.json(), { lists: firstLists });

  const historyAfterRestore = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists/history',
    headers,
  });
  assert.equal(historyAfterRestore.json().versions.length, 3);

  const missing = await app.inject({
    method: 'POST',
    url: '/api/v1/sync/pinned-lists/restore',
    headers,
    payload: { versionId: '999999' },
  });
  assert.equal(missing.statusCode, 404);

  const badVersion = await app.inject({
    method: 'POST',
    url: '/api/v1/sync/pinned-lists/restore',
    headers,
    payload: { versionId: 'not-a-version' },
  });
  assert.equal(badVersion.statusCode, 400);

  const badLimit = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists/history?limit=0',
    headers,
  });
  assert.equal(badLimit.statusCode, 400);

  await app.close();
});

test('requires auth and validates pinned location lists', async () => {
  const app = makeApp();
  const headers = { authorization: 'Bearer alice-token' };

  const unauthenticated = await app.inject({
    method: 'GET',
    url: '/api/v1/sync/pinned-lists',
  });
  assert.equal(unauthenticated.statusCode, 401);

  const validLocation = {
    id: 'loc-1',
    name: '',
    notes: '',
    lng: 151.2,
    lat: -33.8,
  };
  const validList = {
    id: 'list-1',
    name: 'Favourites',
    icon: '⭐',
    locations: [validLocation],
  };

  for (const payload of [
    {},
    { lists: 'not-an-array' },
    { lists: [{ ...validList, name: '' }] },
    { lists: [{ ...validList, icon: '' }] },
    {
      lists: [
        {
          ...validList,
          locations: [{ ...validLocation, lat: -91 }],
        },
      ],
    },
    {
      lists: [
        {
          ...validList,
          locations: [{ ...validLocation, lng: 181 }],
        },
      ],
    },
  ]) {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/sync/pinned-lists',
      headers,
      payload,
    });
    assert.equal(response.statusCode, 400);
  }

  await app.close();
});
