import { constants as fsConstants, promises as fs, type Dirent } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';

export interface SyncHistoryEntry {
  id: string;
  value: unknown;
  createdAt: string;
}

// Per-user JSON values keyed by (user id, item key). A small generic store so
// future sync features (e.g. pins) can reuse the same persistence + auth
// plumbing without a schema change; current consumers are explicit API routes.
export interface SyncStore {
  get(userId: string, key: string): Promise<unknown | null>;
  set(userId: string, key: string, value: unknown): Promise<void>;
  delete(userId: string, key: string): Promise<void>;
  close(): Promise<void>;
  // Save the current value and append a timestamped snapshot to history,
  // pruning snapshots older than retentionDays for this user/key.
  setWithHistory(
    userId: string,
    key: string,
    value: unknown,
    retentionDays: number
  ): Promise<void>;
  listHistory(
    userId: string,
    key: string,
    limit: number,
    retentionDays: number
  ): Promise<SyncHistoryEntry[]>;
  getHistory(
    userId: string,
    key: string,
    historyId: string
  ): Promise<SyncHistoryEntry | null>;
}

export interface FilesystemSyncStoreOptions {
  dataDir: string;
}

const ITEM_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const HISTORY_ID_PATTERN = /^\d+$/;

function hashId(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function serializeValue(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new Error('sync values must be JSON-serializable');
  }
  return serialized;
}

function parseHistoryEnvelope(raw: unknown): SyncHistoryEntry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || !HISTORY_ID_PATTERN.test(record.id)) {
    return null;
  }
  if (
    typeof record.createdAt !== 'string' ||
    Number.isNaN(Date.parse(record.createdAt))
  ) {
    return null;
  }
  if (!Object.prototype.hasOwnProperty.call(record, 'value')) return null;
  return { id: record.id, createdAt: record.createdAt, value: record.value };
}

async function readJsonFile(filePath: string): Promise<unknown | undefined> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  return JSON.parse(raw) as unknown;
}

async function syncDirectory(dirPath: string): Promise<void> {
  const handle = await fs.open(dirPath, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

// Write via a same-directory temp file + fsync + rename so readers never see a
// partial document and a crash cannot leave a truncated current value.
async function writeFileAtomic(
  filePath: string,
  contents: string
): Promise<void> {
  const dirPath = path.dirname(filePath);
  await fs.mkdir(dirPath, { recursive: true, mode: 0o700 });
  const tempPath = path.join(
    dirPath,
    `.${path.basename(filePath)}.${process.pid}.${randomUUID()}.tmp`
  );
  let handle: FileHandle | undefined;
  try {
    const opened = await fs.open(tempPath, 'wx', 0o600);
    handle = opened;
    await opened.writeFile(contents, 'utf8');
    await opened.sync();
    await opened.close();
    handle = undefined;
    await fs.rename(tempPath, filePath);
    await syncDirectory(dirPath);
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined);
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

function compareHistoryDesc(a: SyncHistoryEntry, b: SyncHistoryEntry): number {
  const byCreatedAt = b.createdAt.localeCompare(a.createdAt);
  if (byCreatedAt !== 0) return byCreatedAt;
  const aId = BigInt(a.id);
  const bId = BigInt(b.id);
  if (aId === bId) return 0;
  return aId > bId ? -1 : 1;
}

// Filesystem-backed store: one directory per (user, item), with the current
// value in current.json and immutable history snapshots in history/<id>.json.
// Writes are atomic renames and serialized in-process per user/item, so the
// service is intended to run as a single replica.
export class FilesystemSyncStore implements SyncStore {
  private readonly dataDir: string;
  private readonly queues = new Map<string, Promise<void>>();
  private lastIdMs = 0;
  private idSequence = 0;

  constructor(options: FilesystemSyncStoreOptions) {
    if (!options.dataDir.trim()) {
      throw new Error('dataDir is required');
    }
    this.dataDir = path.resolve(options.dataDir);
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
    await fs.access(this.dataDir, fsConstants.R_OK | fsConstants.W_OK);
  }

  private itemDir(userId: string, key: string): string {
    if (!ITEM_KEY_PATTERN.test(key)) {
      throw new Error(`invalid item key: ${JSON.stringify(key)}`);
    }
    return path.join(this.dataDir, 'users', hashId(userId), key);
  }

  private currentPath(userId: string, key: string): string {
    return path.join(this.itemDir(userId, key), 'current.json');
  }

  private historyDir(userId: string, key: string): string {
    return path.join(this.itemDir(userId, key), 'history');
  }

  private async withLock<T>(
    userId: string,
    key: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const lockKey = `${hashId(userId)}:${key}`;
    const previous = this.queues.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.queues.set(lockKey, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.queues.get(lockKey) === tail) {
        this.queues.delete(lockKey);
      }
    }
  }

  private nextHistoryId(nowMs: number): string {
    if (nowMs <= this.lastIdMs) {
      this.idSequence += 1;
    } else {
      this.lastIdMs = nowMs;
      this.idSequence = 0;
    }
    return `${this.lastIdMs}${String(this.idSequence).padStart(6, '0')}`;
  }

  private async pruneHistory(
    userId: string,
    key: string,
    retentionDays: number
  ): Promise<void> {
    const dirPath = this.historyDir(userId, key);
    let entries: Dirent[];
    try {
      entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    const cutoff = Date.now() - retentionDays * 86_400_000;
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -'.json'.length);
      if (!HISTORY_ID_PATTERN.test(id)) continue;
      const filePath = path.join(dirPath, entry.name);
      const parsed = parseHistoryEnvelope(await readJsonFile(filePath));
      if (!parsed) continue;
      if (Date.parse(parsed.createdAt) < cutoff) {
        await fs.rm(filePath, { force: true });
      }
    }
  }

  async get(userId: string, key: string): Promise<unknown | null> {
    return this.withLock(userId, key, async () => {
      const value = await readJsonFile(this.currentPath(userId, key));
      return value === undefined ? null : value;
    });
  }

  async set(userId: string, key: string, value: unknown): Promise<void> {
    return this.withLock(userId, key, async () => {
      await writeFileAtomic(
        this.currentPath(userId, key),
        serializeValue(value)
      );
    });
  }

  async delete(userId: string, key: string): Promise<void> {
    return this.withLock(userId, key, async () => {
      await fs.rm(this.currentPath(userId, key), { force: true });
    });
  }

  async setWithHistory(
    userId: string,
    key: string,
    value: unknown,
    retentionDays: number
  ): Promise<void> {
    return this.withLock(userId, key, async () => {
      const serialized = serializeValue(value);
      const nowMs = Date.now();
      const entry: SyncHistoryEntry = {
        id: this.nextHistoryId(nowMs),
        value,
        createdAt: new Date(nowMs).toISOString(),
      };
      const snapshotPath = path.join(
        this.historyDir(userId, key),
        `${entry.id}.json`
      );
      // Snapshot first: a crash between the two writes leaves an extra
      // history entry rather than losing the restore point.
      await writeFileAtomic(snapshotPath, JSON.stringify(entry));
      await writeFileAtomic(this.currentPath(userId, key), serialized);
      await this.pruneHistory(userId, key, retentionDays);
    });
  }

  async listHistory(
    userId: string,
    key: string,
    limit: number,
    retentionDays: number
  ): Promise<SyncHistoryEntry[]> {
    return this.withLock(userId, key, async () => {
      await this.pruneHistory(userId, key, retentionDays);
      const dirPath = this.historyDir(userId, key);
      let entries: Dirent[];
      try {
        entries = await fs.readdir(dirPath, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
      const snapshots: SyncHistoryEntry[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const fileId = entry.name.slice(0, -'.json'.length);
        if (!HISTORY_ID_PATTERN.test(fileId)) continue;
        const parsed = parseHistoryEnvelope(
          await readJsonFile(path.join(dirPath, entry.name))
        );
        if (parsed && parsed.id === fileId) snapshots.push(parsed);
      }
      snapshots.sort(compareHistoryDesc);
      return snapshots.slice(0, limit);
    });
  }

  async getHistory(
    userId: string,
    key: string,
    historyId: string
  ): Promise<SyncHistoryEntry | null> {
    if (!HISTORY_ID_PATTERN.test(historyId)) return null;
    return this.withLock(userId, key, async () => {
      const raw = await readJsonFile(
        path.join(this.historyDir(userId, key), `${historyId}.json`)
      );
      if (raw === undefined) return null;
      const parsed = parseHistoryEnvelope(raw);
      if (!parsed || parsed.id !== historyId) {
        throw new Error('stored history entry is invalid');
      }
      return parsed;
    });
  }

  async close(): Promise<void> {
    await Promise.allSettled([...this.queues.values()]);
  }
}
