import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { PostgresDatabase, SqliteDatabase, type SqlDatabase } from './database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function resolveDatabasePath(customPath?: string): string {
  const configured = customPath ?? process.env.DATABASE_PATH ?? './data/reliefmesh.sqlite';
  if (configured === ':memory:') {
    return configured;
  }
  const serverRoot = path.resolve(__dirname, '../..');
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(serverRoot, configured);
}

export function openDatabase(dbPath?: string): SqlDatabase {
  if (!dbPath && process.env.DATABASE_URL) {
    const configuredMax = Number(process.env.DB_POOL_MAX ?? 10);
    const max = Number.isInteger(configuredMax) && configuredMax > 0 ? configuredMax : 10;
    return new PostgresDatabase(
      new Pool({
        connectionString: process.env.DATABASE_URL,
        max,
        connectionTimeoutMillis: 10_000,
        idleTimeoutMillis: 30_000,
      })
    );
  }

  const resolved = resolveDatabasePath(dbPath);
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  return new SqliteDatabase(db);
}

export async function getPragmaStatus(db: SqlDatabase): Promise<{
  walMode: boolean;
  foreignKeys: boolean;
}> {
  if (db.engine !== 'sqlite') {
    return { walMode: false, foreignKeys: true };
  }
  const journalRow = await db.prepare('PRAGMA journal_mode;').get() as { journal_mode?: string } | undefined;
  const fkRow = await db.prepare('PRAGMA foreign_keys;').get() as { foreign_keys?: number } | undefined;
  return {
    walMode: String(journalRow?.journal_mode ?? '').toLowerCase() === 'wal',
    foreignKeys: Number(fkRow?.foreign_keys ?? 0) === 1,
  };
}
