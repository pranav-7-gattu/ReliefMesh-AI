import type { DatabaseSync } from 'node:sqlite';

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
      VALUES (?, ?, ?, 'idle', 0, 1, datetime('now'))
    `).run(DEFAULT_SIM_ID, 'Coastal Cyclone Delta (Simulated)', 'coastal_cyclone');

    const sectors = [
      ['sec-a1', 'A1', 'Harbor Ward', 0, 0, 14200, 3100, 'severe', 'outage', 'degraded'],
      ['sec-a2', 'A2', 'Old Port District', 1, 0, 9800, 1850, 'high', 'degraded', 'online'],
      ['sec-b1', 'B1', 'Rivergate Medical Hub', 0, 1, 18500, 5400, 'high', 'degraded', 'online'],
      ['sec-b2', 'B2', 'Central Transit Spine', 1, 1, 22400, 4100, 'moderate', 'online', 'online'],
      ['sec-c1', 'C1', 'Eastwood Heights', 0, 2, 11200, 1900, 'low', 'online', 'online'],
      ['sec-c2', 'C2', 'Northridge Ridgeway', 1, 2, 8900, 1200, 'low', 'online', 'online'],
    ] as const;

    const insertSector = db.prepare(`
      INSERT INTO sectors (
        id, simulation_id, code, name, grid_x, grid_y,
        population_est, vulnerable_pop_est, hazard_level, power_status, comms_status, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const s of sectors) {
      insertSector.run(s[0], DEFAULT_SIM_ID, s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9]);
    }

    const roads = [
      ['road-01', 'sec-a1', 'sec-a2', 'Harbor Causeway', 'blocked', 6, 0.92, 0.88, 'Storm surge debris blockage (Simulated)'],
      ['road-02', 'sec-a1', 'sec-b1', 'Seawall Boulevard', 'flooded', 7, 0.68, 0.72, 'Partial tidal flooding (Simulated)'],
      ['road-03', 'sec-a2', 'sec-b2', 'Dockside Arterial', 'congested', 5, 0.25, 0.35, null],
      ['road-04', 'sec-b1', 'sec-b2', 'Medical Corridor Ave', 'clear', 4, 0.1, 0.15, null],
      ['road-05', 'sec-b1', 'sec-c1', 'Highland Bypass', 'clear', 6, 0.05, 0.12, null],
      ['road-06', 'sec-b2', 'sec-c2', 'Transit Expressway', 'clear', 5, 0.05, 0.1, null],
      ['road-07', 'sec-c1', 'sec-c2', 'Ridgeway Connector', 'clear', 5, 0.02, 0.08, null],
      ['road-08', 'sec-a2', 'sec-c2', 'Outer East Loop', 'congested', 9, 0.18, 0.28, null],
    ] as const;

    const insertRoad = db.prepare(`
      INSERT INTO road_segments (
        id, simulation_id, from_sector_id, to_sector_id, name,
        condition, base_time_min, flood_severity, env_risk, blockage_reason, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const r of roads) {
      insertRoad.run(r[0], DEFAULT_SIM_ID, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]);
    }

    const vehicles = [
      ['veh-01', 'MED-01', 'ambulance', 'available', 'sec-b2', 520, 260, 4, 92],
      ['veh-02', 'MED-02', 'ambulance', 'available', 'sec-c1', 210, 430, 4, 88],
      ['veh-03', 'SAR-01', 'rescue_truck', 'available', 'sec-b2', 500, 290, 12, 95],
      ['veh-04', 'FIR-01', 'fire_engine', 'available', 'sec-c2', 540, 440, 8, 90],
      ['veh-05', 'SUP-01', 'supply_van', 'available', 'sec-c1', 240, 450, 20, 86],
      ['veh-06', 'BOT-01', 'boat', 'available', 'sec-a2', 510, 110, 10, 94],
      ['veh-07', 'DRN-01', 'drone', 'available', 'sec-b1', 220, 270, 2, 98],
    ] as const;

    const insertVehicle = db.prepare(`
      INSERT INTO vehicles (
        id, simulation_id, callsign, unit_type, status,
        current_sector_id, pos_x, pos_y, capacity, fuel_pct, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const v of vehicles) {
      insertVehicle.run(v[0], DEFAULT_SIM_ID, v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8]);
    }

    const shelters = [
      ['shl-01', 'sec-b1', 'Rivergate Civic Shelter', 'open', 450, 210, 40, 16, 86, 82, 180, 240],
      ['shl-02', 'sec-c1', 'Eastwood High School Dome', 'open', 600, 145, 25, 5, 95, 96, 175, 420],
      ['shl-03', 'sec-c2', 'Northridge Relief Center', 'open', 350, 80, 15, 2, 98, 100, 560, 420],
    ] as const;

    const insertShelter = db.prepare(`
      INSERT INTO shelters (
        id, simulation_id, sector_id, name, status,
        capacity_total, occupancy_current, medical_beds_total, medical_beds_used,
        water_pct, power_pct, pos_x, pos_y
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const sh of shelters) {
      insertShelter.run(sh[0], DEFAULT_SIM_ID, sh[1], sh[2], sh[3], sh[4], sh[5], sh[6], sh[7], sh[8], sh[9], sh[10], sh[11]);
    }

    const depots = [
      ['dep-01', 'sec-c1', 'Eastwood Staging Depot', 1400, 2200, 180, 14],
      ['dep-02', 'sec-b2', 'Central Logistics Vault', 950, 1600, 130, 9],
    ] as const;

    const insertDepot = db.prepare(`
      INSERT INTO supply_depots (
        id, simulation_id, sector_id, name, food_units, water_units, medical_kits, generator_units
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of depots) {
      insertDepot.run(d[0], DEFAULT_SIM_ID, d[1], d[2], d[3], d[4], d[5], d[6]);
    }

    const weather = [
      ['wx-a1', 'sec-a1', 'Cyclonic Surge', 112, 74, 1.45, 1.2, 0.91],
      ['wx-a2', 'sec-a2', 'Heavy Gale', 88, 52, 0.75, 2.4, 0.74],
      ['wx-b1', 'sec-b1', 'Squall Line', 68, 38, 0.42, 4.1, 0.56],
      ['wx-b2', 'sec-b2', 'Rain Bands', 54, 24, 0.15, 6.0, 0.36],
      ['wx-c1', 'sec-c1', 'Overcast Gusts', 32, 9, 0.02, 8.5, 0.18],
      ['wx-c2', 'sec-c2', 'Light Rain', 26, 6, 0.0, 9.2, 0.12],
    ] as const;

    const insertWeather = db.prepare(`
      INSERT INTO weather_snapshots (
        id, simulation_id, sector_id, condition, wind_kph, rainfall_mm_hr,
        flood_depth_m, visibility_km, severity_index, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const w of weather) {
      insertWeather.run(w[0], DEFAULT_SIM_ID, w[1], w[2], w[3], w[4], w[5], w[6], w[7]);
    }

    const incidents = [
      [
        'inc-01', 'sec-a1', 'Flooded Senior Care Wing',
        'Ground-floor storm surge trapped 38 elderly residents with backup generator failing.',
        'rescue', 'P1', 'open', 52, 38, 2, 165, 95,
      ],
      [
        'inc-02', 'sec-b1', 'Hospital Dialysis Power Drop',
        'Outpatient clinic requires emergency portable medical power and insulin cold-chain kits.',
        'medical', 'P1', 'open', 44, 29, 0, 230, 265,
      ],
      [
        'inc-03', 'sec-a2', 'Substation Transformer Arc Fire',
        'Windborne debris sparked electrical fire adjacent to coastal warehouse block.',
        'fire', 'P2', 'open', 24, 4, 1, 525, 125,
      ],
      [
        'inc-04', 'sec-b2', 'Transit Shelter Water Shortage',
        'Temporary neighborhood gathering point low on clean potable water and rations.',
        'supply', 'P3', 'open', 95, 18, 0, 505, 275,
      ],
    ] as const;

    const insertIncident = db.prepare(`
      INSERT INTO incidents (
        id, simulation_id, sector_id, title, description, category, severity,
        status, people_affected, vulnerable_affected, casualties_est, pos_x, pos_y
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const inc of incidents) {
      insertIncident.run(
        inc[0], DEFAULT_SIM_ID, inc[1], inc[2], inc[3], inc[4],
        inc[5], inc[6], inc[7], inc[8], inc[9], inc[10], inc[11]
      );
    }

    db.prepare(`
      INSERT INTO intervention_snapshots (
        id, simulation_id, snapshot_type, tick_count,
        avg_eta_min, on_time_pct, supply_utilization_pct, supplies_delivered,
        incident_coverage_pct, vulnerable_reached_pct, avg_route_risk, is_simulated
      ) VALUES (?, ?, 'before_baseline', 0, 28.5, 34.0, 12.0, 0, 0.0, 0.0, 0.78, 1)
    `).run('snap-baseline-01', DEFAULT_SIM_ID);

    db.prepare(`
      INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated)
      VALUES (?, ?, 'info', 'simulation', ?, ?, 1)
    `).run(
      'evt-init-01',
      DEFAULT_SIM_ID,
      'Simulated scenario "Coastal Cyclone Delta" initialized with 6 sectors, 7 fleet units, 3 shelters, and 4 open incidents.',
      JSON.stringify({ scenarioType: 'coastal_cyclone', source: 'deterministic_seed' })
    );

    db.exec('COMMIT;');
    return { seeded: true, simulationId: DEFAULT_SIM_ID };
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}
