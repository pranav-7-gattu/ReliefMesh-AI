import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initializeDatabase } from './init.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const command = process.argv[2] ?? 'init';
const ctx = await initializeDatabase();

try {
  if (command === 'init') {
    console.log(JSON.stringify({
      action: 'db:init',
      engine: ctx.db.engine,
      walMode: ctx.walMode,
      foreignKeys: ctx.foreignKeys,
      migrationsApplied: ctx.migrationsApplied,
      seeded: ctx.seeded,
      defaultSimulationId: ctx.defaultSimulationId,
    }, null, 2));
  } else if (command === 'verify') {
    let fkViolations = 0;
    let integrityCheck = 'ok';
    let tableRows: Array<{ name: string }>;

    if (ctx.db.engine === 'sqlite') {
      fkViolations = (await ctx.db.prepare('PRAGMA foreign_key_check;').all()).length;
      const integrity = await ctx.db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
      integrityCheck = integrity.integrity_check;
      tableRows = await ctx.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC")
        .all() as Array<{ name: string }>;
    } else {
      await ctx.db.prepare('SELECT 1').get();
      tableRows = await ctx.db
        .prepare("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name")
        .all() as Array<{ name: string }>;
    }

    const tableCounts: Record<string, number> = {};
    for (const table of tableRows) {
      const row = await ctx.db.prepare(`SELECT COUNT(*) AS count FROM "${table.name}"`).get() as { count: number | string };
      tableCounts[table.name] = Number(row.count);
    }

    console.log(JSON.stringify({
      action: 'db:verify',
      engine: ctx.db.engine,
      nodeVersion: process.version,
      walMode: ctx.walMode,
      foreignKeys: ctx.foreignKeys,
      integrityCheck,
      foreignKeyViolations: fkViolations,
      migrationsApplied: ctx.migrationsApplied,
      tableCount: tableRows.length,
      tableCounts,
    }, null, 2));

    if (
      (ctx.db.engine === 'sqlite' && !ctx.walMode) ||
      !ctx.foreignKeys ||
      fkViolations > 0 ||
      integrityCheck !== 'ok'
    ) {
      process.exitCode = 1;
    }
  } else {
    console.error(`Unknown db command: ${command}`);
    process.exitCode = 1;
  }
} finally {
  await ctx.db.close();
}
