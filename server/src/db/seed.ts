import type { DatabaseSync } from 'node:sqlite';
import { getScenarioDefaultName, seedScenarioRecords } from '../simulation/scenarios.js';

const DEFAULT_SIM_ID = 'sim-coastal-cyclone-01';

export function seedDatabaseIfEmpty(db: DatabaseSync): { seeded: boolean; simulationId: string } {
  const existing = db
    .prepare('SELECT COUNT(*) AS count FROM simulations')
    .get() as { count: number };

  if (Number(existing.count) > 0) {
    const first = db
      .prepare('SELECT id FROM simulations ORDER BY created_at ASC LIMIT 1')
      .get() as { id: string };
    return { seeded: false, simulationId: first.id };
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO simulations (id, name, scenario_type, status, tick_count, speed_multiplier, baseline_captured_at)
      VALUES (?, ?, 'coastal_cyclone', 'idle', 0, 1, datetime('now'))
    `).run(DEFAULT_SIM_ID, getScenarioDefaultName('coastal_cyclone'));

    seedScenarioRecords(db, DEFAULT_SIM_ID, 'coastal_cyclone', { useRawIds: true });

    db.exec('COMMIT;');
    return { seeded: true, simulationId: DEFAULT_SIM_ID };
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw error;
  }
}
