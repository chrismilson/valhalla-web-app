import pg from 'pg';

const { Pool } = pg;

// Per-user JSON values keyed by (user id, item key). A small generic store so
// future sync features (e.g. pins) can reuse the same persistence + auth
// plumbing without a schema change; current consumers are explicit API routes.
export interface SyncStore {
  get(userId: string, key: string): Promise<unknown | null>;
  set(userId: string, key: string, value: unknown): Promise<void>;
  delete(userId: string, key: string): Promise<void>;
  close(): Promise<void>;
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
