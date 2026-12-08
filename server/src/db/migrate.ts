import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SqlDatabase } from './database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface MigrationResult {
  applied: string[];
  totalApplied: number;
}

function getMigrationsDirectory(): string {
  const localDir = path.join(__dirname, 'migrations');
  return fs.existsSync(localDir) ? localDir : path.resolve(__dirname, '../../src/db/migrations');
}

export async function runMigrations(db: SqlDatabase): Promise<MigrationResult> {
  const files = fs
    .readdirSync(getMigrationsDirectory())
    .filter((file) => file.endsWith('.sql'))
    .sort();
  return db.transaction(async () => {
    if (db.engine === 'postgres') {
      await db.prepare("SELECT pg_advisory_xact_lock(hashtext('reliefmesh_schema_migrations'))").get();
      await db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          id TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
        );
      `);
    } else {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          id TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
    }

    const existingRows = await db.prepare('SELECT id FROM schema_migrations').all() as Array<{ id: string }>;
    const appliedSet = new Set(existingRows.map((row) => row.id));
    const newlyApplied: string[] = [];
    for (const file of files) {
      if (appliedSet.has(file)) continue;
      let sql = fs.readFileSync(path.join(getMigrationsDirectory(), file), 'utf8');
      if (db.engine === 'postgres') {
        sql = sql
          .replace(/datetime\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP::text')
          .replace(/\bREAL\b/gi, 'DOUBLE PRECISION');
      }
      await db.exec(sql);
      await db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(file);
      newlyApplied.push(file);
    }

    const totalRow = await db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get() as { count: number | string };
    return { applied: newlyApplied, totalApplied: Number(totalRow.count) };
  });
}
