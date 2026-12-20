import pg from 'pg';

const { Pool } = pg;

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

export class PostgresSyncStore implements SyncStore {
  private readonly pool: pg.Pool;

  constructor(config: pg.PoolConfig = {}) {
    this.pool = new Pool(config);
  }

  async migrate(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS user_sync_items (
        user_id text NOT NULL,
        item_key text NOT NULL,
        value jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, item_key)
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS user_sync_item_history (
        id bigserial PRIMARY KEY,
        user_id text NOT NULL,
        item_key text NOT NULL,
        value jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS user_sync_item_history_lookup
        ON user_sync_item_history (user_id, item_key, id DESC)
    `);
  }

  async get(userId: string, key: string): Promise<unknown | null> {
    const result = await this.pool.query<{ value: unknown }>(
      'SELECT value FROM user_sync_items WHERE user_id = $1 AND item_key = $2',
      [userId, key]
    );
    const row = result.rows[0];
    return row ? row.value : null;
  }

  async set(userId: string, key: string, value: unknown): Promise<void> {
    await this.pool.query(
      `INSERT INTO user_sync_items (user_id, item_key, value, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (user_id, item_key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [userId, key, JSON.stringify(value)]
    );
  }

  async setWithHistory(
    userId: string,
    key: string,
    value: unknown,
    retentionDays: number
  ): Promise<void> {
    const serialized = JSON.stringify(value);
    const retentionSeconds = retentionDays * 86400;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO user_sync_items (user_id, item_key, value, updated_at)
         VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (user_id, item_key)
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [userId, key, serialized]
      );
      await client.query(
        `INSERT INTO user_sync_item_history (user_id, item_key, value)
         VALUES ($1, $2, $3::jsonb)`,
        [userId, key, serialized]
      );
      await client.query(
        `DELETE FROM user_sync_item_history
         WHERE user_id = $1 AND item_key = $2
           AND created_at < now() - ($3::double precision * interval '1 second')`,
        [userId, key, retentionSeconds]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listHistory(
    userId: string,
    key: string,
    limit: number,
    retentionDays: number
  ): Promise<SyncHistoryEntry[]> {
    const retentionSeconds = retentionDays * 86400;
    await this.pool.query(
      `DELETE FROM user_sync_item_history
       WHERE user_id = $1 AND item_key = $2
         AND created_at < now() - ($3::double precision * interval '1 second')`,
      [userId, key, retentionSeconds]
    );
    const result = await this.pool.query<{
      id: string;
      value: unknown;
      created_at: Date;
    }>(
      `SELECT id::text AS id, value, created_at
       FROM user_sync_item_history
       WHERE user_id = $1 AND item_key = $2
       ORDER BY id DESC
       LIMIT $3`,
      [userId, key, limit]
    );
    return result.rows.map((row) => ({
      id: row.id,
      value: row.value,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async getHistory(
    userId: string,
    key: string,
    historyId: string
  ): Promise<SyncHistoryEntry | null> {
    const result = await this.pool.query<{
      id: string;
      value: unknown;
      created_at: Date;
    }>(
      `SELECT id::text AS id, value, created_at
       FROM user_sync_item_history
       WHERE user_id = $1 AND item_key = $2 AND id = $3::bigint`,
      [userId, key, historyId]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      value: row.value,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async delete(userId: string, key: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM user_sync_items WHERE user_id = $1 AND item_key = $2',
      [userId, key]
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
