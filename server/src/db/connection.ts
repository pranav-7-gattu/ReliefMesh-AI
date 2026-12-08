import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

export function openDatabase(dbPath?: string): DatabaseSync {
  const resolved = resolveDatabasePath(dbPath);
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

export function getPragmaStatus(db: DatabaseSync): {
  walMode: boolean;
  foreignKeys: boolean;
} {
  const journalRow = db.prepare('PRAGMA journal_mode;').get() as { journal_mode?: string } | undefined;
  const fkRow = db.prepare('PRAGMA foreign_keys;').get() as { foreign_keys?: number } | undefined;
  return {
    walMode: String(journalRow?.journal_mode ?? '').toLowerCase() === 'wal',
    foreignKeys: Number(fkRow?.foreign_keys ?? 0) === 1,
  };
}
