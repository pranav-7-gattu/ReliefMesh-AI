import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface MigrationResult {
  applied: string[];
  totalApplied: number;
}

export function runMigrations(db: DatabaseSync): MigrationResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const localDir = path.join(__dirname, 'migrations');
  const srcFallbackDir = path.resolve(__dirname, '../../src/db/migrations');
  const migrationsDir = fs.existsSync(localDir) ? localDir : srcFallbackDir;
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const existingRows = db
    .prepare('SELECT id FROM schema_migrations')
    .all() as Array<{ id: string }>;
  const appliedSet = new Set(existingRows.map((row) => row.id));

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (appliedSet.has(file)) {
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(file);
      db.exec('COMMIT;');
      newlyApplied.push(file);
    } catch (error) {
      db.exec('ROLLBACK;');
      throw error;
    }
  }

  const totalRow = db
    .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
    .get() as { count: number };

  return {
    applied: newlyApplied,
    totalApplied: Number(totalRow.count),
  };
}
