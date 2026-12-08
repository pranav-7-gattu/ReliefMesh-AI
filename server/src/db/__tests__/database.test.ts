import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { PostgresDatabase } from '../database.js';
import { openDatabase } from '../connection.js';
import { runMigrations } from '../migrate.js';

class FakeClient {
  readonly queries: string[] = [];

  async query(sql: string): Promise<QueryResult<Record<string, unknown>>> {
    this.queries.push(sql);
    const rows = sql.includes('COUNT(*)')
      ? [{ count: '2' }]
      : sql.includes('SELECT id FROM schema_migrations')
        ? []
        : [];
    return { command: 'SELECT', rows, rowCount: rows.length, oid: 0, fields: [] };
  }

  release(): void {}
}

function createDatabase() {
  const clients: FakeClient[] = [];
  const poolQueries: string[] = [];
  const pool = {
    async connect() {
      const client = new FakeClient();
      clients.push(client);
      return client as unknown as PoolClient;
    },
    async query(sql: string) {
      poolQueries.push(sql);
      return { rows: [{ value: 42 }], rowCount: 1, sql };
    },
    async end() {},
  } as unknown as Pool;
  return { db: new PostgresDatabase(pool), clients, poolQueries };
}

describe('PostgreSQL database adapter', () => {
  it('selects PostgreSQL from DATABASE_URL while preserving explicit in-memory SQLite', async () => {
    const previousUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:5432/reliefmesh';
    try {
      const memory = openDatabase(':memory:');
      assert.equal(memory.engine, 'sqlite');
      await memory.close();

      const postgres = openDatabase();
      assert.equal(postgres.engine, 'postgres');
      await postgres.close();
    } finally {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    }
  });

  it('converts only unquoted positional placeholders and returns pg rows', async () => {
    const { db, poolQueries } = createDatabase();
    const row = await db.prepare(`SELECT ? AS value, '?' AS literal, "?" AS "?"`).get(42);
    assert.equal(row?.value, 42);
    assert.deepEqual(poolQueries, [`SELECT $1 AS value, '?' AS literal, "?" AS "?"`]);
    await db.close();
  });

  it('keeps concurrent transactions isolated on their own pooled clients', async () => {
    const { db, clients } = createDatabase();
    await Promise.all([
      db.transaction(async () => {
        await db.prepare('UPDATE sample SET value = ?').run('first');
        await new Promise((resolve) => setTimeout(resolve, 5));
      }),
      db.transaction(async () => {
        await db.prepare('UPDATE sample SET value = ?').run('second');
      }),
    ]);

    assert.equal(clients.length, 2);
    assert.deepEqual(
      clients.map((client) => client.queries[0]),
      ['BEGIN', 'BEGIN']
    );
    assert.ok(clients.every((client) => client.queries.includes('COMMIT')));
    assert.ok(clients.every((client) => client.queries.some((sql) => sql.includes('UPDATE sample SET value = $1'))));
    await db.close();
  });

  it('applies ordered migrations with PostgreSQL-compatible timestamp defaults', async () => {
    const { db, clients } = createDatabase();
    const result = await runMigrations(db);
    assert.deepEqual(result, {
      applied: ['001_initial_schema.sql', '002_baseline_columns.sql'],
      totalApplied: 2,
    });
    const executedSql = clients[0]!.queries.join('\n');
    assert.match(executedSql, /CURRENT_TIMESTAMP::text/);
    assert.doesNotMatch(executedSql, /datetime\(\s*'now'\s*\)/i);
    assert.match(executedSql, /base_time_min DOUBLE PRECISION/);
    assert.match(executedSql, /CREATE INDEX IF NOT EXISTS idx_incidents_sim_status/);
    await db.close();
  });

  it('serializes asynchronous transactions on the SQLite connection', async () => {
    const db = openDatabase(':memory:');
    let active = 0;
    let maxActive = 0;
    await Promise.all([
      db.transaction(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
      }),
      db.transaction(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        active--;
      }),
    ]);
    assert.equal(maxActive, 1);
    await db.close();
  });
});
