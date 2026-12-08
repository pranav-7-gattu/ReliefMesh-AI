import type { SqlDatabase } from './database.js';
import { getScenarioDefaultName, seedScenarioRecords } from '../simulation/scenarios.js';

const DEFAULT_SIM_ID = 'sim-coastal-cyclone-01';

export async function seedDatabaseIfEmpty(
  db: SqlDatabase
): Promise<{ seeded: boolean; simulationId: string }> {
  return db.transaction(async () => {
    if (db.engine === 'postgres') {
      await db.prepare("SELECT pg_advisory_xact_lock(hashtext('reliefmesh_initial_seed'))").get();
    }
    const existing = await db
      .prepare('SELECT COUNT(*) AS count FROM simulations')
      .get() as { count: number | string };
    if (Number(existing.count) > 0) {
      const first = await db
        .prepare('SELECT id FROM simulations ORDER BY created_at ASC LIMIT 1')
        .get() as { id: string };
      return { seeded: false, simulationId: first.id };
    }

    await db.prepare(`
      INSERT INTO simulations (id, name, scenario_type, status, tick_count, speed_multiplier, baseline_captured_at)
      VALUES (?, ?, 'coastal_cyclone', 'idle', 0, 1, datetime('now'))
    `).run(DEFAULT_SIM_ID, getScenarioDefaultName('coastal_cyclone'));
    await seedScenarioRecords(db, DEFAULT_SIM_ID, 'coastal_cyclone', { useRawIds: true });
    return { seeded: true, simulationId: DEFAULT_SIM_ID };
  });
}
