import { initializeDatabase } from './init.js';

const command = process.argv[2] ?? 'init';

const ctx = initializeDatabase();

try {
  if (command === 'init') {
    console.log(
      JSON.stringify(
        {
          action: 'db:init',
          walMode: ctx.walMode,
          foreignKeys: ctx.foreignKeys,
          migrationsApplied: ctx.migrationsApplied,
          seeded: ctx.seeded,
          defaultSimulationId: ctx.defaultSimulationId,
        },
        null,
        2
      )
    );
  } else if (command === 'verify') {
    const fkViolations = ctx.db.prepare('PRAGMA foreign_key_check;').all();
    const integrity = ctx.db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
    const tables = ctx.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC")
      .all() as Array<{ name: string }>;

    const tableCounts: Record<string, number> = {};
    for (const t of tables) {
      const row = ctx.db.prepare(`SELECT COUNT(*) AS count FROM "${t.name}"`).get() as { count: number };
      tableCounts[t.name] = Number(row.count);
    }

    console.log(
      JSON.stringify(
        {
          action: 'db:verify',
          nodeVersion: process.version,
          walMode: ctx.walMode,
          foreignKeys: ctx.foreignKeys,
          integrityCheck: integrity.integrity_check,
          foreignKeyViolations: fkViolations.length,
          migrationsApplied: ctx.migrationsApplied,
          tableCount: tables.length,
          tableCounts,
        },
        null,
        2
      )
    );

    if (!ctx.walMode || !ctx.foreignKeys || fkViolations.length > 0 || integrity.integrity_check !== 'ok') {
      process.exitCode = 1;
    }
  } else {
    console.error(`Unknown db command: ${command}`);
    process.exitCode = 1;
  }
} finally {
  ctx.db.close();
}
