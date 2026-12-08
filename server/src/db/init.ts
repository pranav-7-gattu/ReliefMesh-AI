import type { DatabaseSync } from 'node:sqlite';
import { getPragmaStatus, openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';
import { seedDatabaseIfEmpty } from './seed.js';

export interface DatabaseContext {
  db: DatabaseSync;
  walMode: boolean;
  foreignKeys: boolean;
  migrationsApplied: number;
  seeded: boolean;
  defaultSimulationId: string;
}

export function initializeDatabase(dbPath?: string): DatabaseContext {
  const db = openDatabase(dbPath);
  const pragmas = getPragmaStatus(db);
  const migrationResult = runMigrations(db);
  const seedResult = seedDatabaseIfEmpty(db);

  return {
    db,
    walMode: pragmas.walMode,
    foreignKeys: pragmas.foreignKeys,
    migrationsApplied: migrationResult.totalApplied,
    seeded: seedResult.seeded,
    defaultSimulationId: seedResult.simulationId,
  };
}
