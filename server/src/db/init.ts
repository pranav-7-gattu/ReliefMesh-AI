import type { SqlDatabase } from './database.js';
import { getPragmaStatus, openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';
import { seedDatabaseIfEmpty } from './seed.js';

export interface DatabaseContext {
  db: SqlDatabase;
  walMode: boolean;
  foreignKeys: boolean;
  migrationsApplied: number;
  seeded: boolean;
  defaultSimulationId: string;
}

export async function initializeDatabase(dbPath?: string): Promise<DatabaseContext> {
  const db = openDatabase(dbPath);
  try {
    const pragmas = await getPragmaStatus(db);
    const migrationResult = await runMigrations(db);
    const seedResult = await seedDatabaseIfEmpty(db);
    return {
      db,
      walMode: pragmas.walMode,
      foreignKeys: pragmas.foreignKeys,
      migrationsApplied: migrationResult.totalApplied,
      seeded: seedResult.seeded,
      defaultSimulationId: seedResult.simulationId,
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
