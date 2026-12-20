import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { FilesystemSyncStore } from './store.js';

async function makeStore(): Promise<{
  store: FilesystemSyncStore;
  dataDir: string;
}> {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maps-sync-'));
  const store = new FilesystemSyncStore({ dataDir });
  await store.init();
  return { store, dataDir };
}

function itemDir(dataDir: string, userId: string, key: string): string {
  const userHash = createHash('sha256').update(userId).digest('hex');
  return path.join(dataDir, 'users', userHash, key);
}

test('stores, returns and deletes JSON values per user and key', async () => {
  const { store, dataDir } = await makeStore();
  try {
    assert.equal(await store.get('alice', 'dawarich-api-key'), null);
    await store.set('alice', 'dawarich-api-key', 'secret-key');
    assert.equal(await store.get('alice', 'dawarich-api-key'), 'secret-key');
    assert.equal(await store.get('bob', 'dawarich-api-key'), null);

    // An explicit empty document is distinct from "never synced".
    await store.set('alice', 'pinned-lists', []);
    assert.deepEqual(await store.get('alice', 'pinned-lists'), []);

    await store.delete('alice', 'pinned-lists');
    assert.equal(await store.get('alice', 'pinned-lists'), null);
    await store.delete('alice', 'pinned-lists');

    const currentPath = path.join(
      itemDir(dataDir, 'alice', 'dawarich-api-key'),
      'current.json'
    );
    assert.equal(
      JSON.parse(await fs.readFile(currentPath, 'utf8')),
      'secret-key'
    );
    const stat = await fs.stat(currentPath);
    assert.equal(stat.mode & 0o777, 0o600);
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('hashes arbitrary user ids and rejects unsafe item keys', async () => {
  const { store, dataDir } = await makeStore();
  try {
    const userId = '../../etc/passwd';
    await store.set(userId, 'pinned-lists', [{ id: 'list-1' }]);
    assert.deepEqual(await store.get(userId, 'pinned-lists'), [
      { id: 'list-1' },
    ]);
    assert.deepEqual(await store.get('../../etc/passwd', 'pinned-lists'), [
      { id: 'list-1' },
    ]);
    assert.equal(await store.get('alice', 'pinned-lists'), null);

    await assert.rejects(
      () => store.get('alice', '../escape'),
      /invalid item key/
    );
    await assert.rejects(
      () => store.set('alice', '.hidden', 1),
      /invalid item key/
    );
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('keeps pinned-list history newest first and fetches by id', async () => {
  const { store, dataDir } = await makeStore();
  try {
    await store.setWithHistory('alice', 'pinned-lists', [{ id: 'one' }], 30);
    await store.setWithHistory('alice', 'pinned-lists', [], 30);

    assert.deepEqual(await store.get('alice', 'pinned-lists'), []);
    const history = await store.listHistory('alice', 'pinned-lists', 50, 30);
    assert.equal(history.length, 2);
    assert.deepEqual(history[0]?.value, []);
    assert.deepEqual(history[1]?.value, [{ id: 'one' }]);
    assert.match(history[0]!.id, /^\d+$/);
    assert.equal(typeof history[0]?.createdAt, 'string');

    const limited = await store.listHistory('alice', 'pinned-lists', 1, 30);
    assert.deepEqual(limited, [history[0]]);

    const fetched = await store.getHistory(
      'alice',
      'pinned-lists',
      history[1]!.id
    );
    assert.deepEqual(fetched, history[1]);
    assert.equal(
      await store.getHistory('alice', 'pinned-lists', '99999999999999999999'),
      null
    );
    assert.equal(
      await store.getHistory('alice', 'pinned-lists', 'not-a-id'),
      null
    );
    assert.deepEqual(
      await store.listHistory('bob', 'pinned-lists', 50, 30),
      []
    );

    // Deleting the current value leaves history intact (matching restore UX).
    await store.delete('alice', 'pinned-lists');
    assert.equal(await store.get('alice', 'pinned-lists'), null);
    assert.equal(
      (await store.listHistory('alice', 'pinned-lists', 50, 30)).length,
      2
    );

    const historyFiles = await fs.readdir(
      path.join(itemDir(dataDir, 'alice', 'pinned-lists'), 'history')
    );
    assert.equal(historyFiles.length, 2);
    assert.equal(
      historyFiles.some((name) => name.endsWith('.tmp')),
      false
    );
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('prunes history snapshots older than the retention window', async () => {
  const { store, dataDir } = await makeStore();
  try {
    const historyDir = path.join(
      itemDir(dataDir, 'alice', 'pinned-lists'),
      'history'
    );
    await fs.mkdir(historyDir, { recursive: true, mode: 0o700 });
    const oldId = '1000000000000000001';
    await fs.writeFile(
      path.join(historyDir, `${oldId}.json`),
      JSON.stringify({
        id: oldId,
        value: [{ id: 'old' }],
        createdAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      }),
      { mode: 0o600 }
    );

    await store.setWithHistory('alice', 'pinned-lists', [{ id: 'new' }], 7);
    const history = await store.listHistory('alice', 'pinned-lists', 50, 7);
    assert.equal(history.length, 1);
    assert.deepEqual(history[0]?.value, [{ id: 'new' }]);
    assert.equal(await store.getHistory('alice', 'pinned-lists', oldId), null);
    assert.deepEqual(
      (await fs.readdir(historyDir)).filter((name) => name === `${oldId}.json`),
      []
    );
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('serializes concurrent writes without duplicate history ids', async () => {
  const { store, dataDir } = await makeStore();
  try {
    const count = 20;
    await Promise.all(
      Array.from({ length: count }, (_, index) =>
        store.setWithHistory('alice', 'pinned-lists', [index], 30)
      )
    );
    const history = await store.listHistory('alice', 'pinned-lists', 200, 30);
    assert.equal(history.length, count);
    assert.equal(new Set(history.map((entry) => entry.id)).size, count);
    assert.equal(
      history.every((entry) => /^\d+$/.test(entry.id)),
      true
    );
    const current = await store.get('alice', 'pinned-lists');
    assert.equal(Array.isArray(current), true);
    assert.equal((current as number[]).length, 1);
    assert.equal(
      (current as number[])[0]! >= 0 && (current as number[])[0]! < count,
      true
    );

    const historyDir = path.join(
      itemDir(dataDir, 'alice', 'pinned-lists'),
      'history'
    );
    const names = await fs.readdir(historyDir);
    assert.equal(
      names.some((name) => name.endsWith('.tmp')),
      false
    );
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('rejects non-JSON values and empty dataDir', async () => {
  const { store, dataDir } = await makeStore();
  try {
    await assert.rejects(() => store.set('alice', 'pinned-lists', undefined));
    assert.throws(
      () => new FilesystemSyncStore({ dataDir: '   ' }),
      /dataDir is required/
    );
  } finally {
    await store.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});
