import type { SqlDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';
import type { ScenarioType } from '@reliefmesh/shared';

interface ScenarioTemplate {
  defaultName: string;
  sectors: ReadonlyArray<readonly [string, string, string, number, number, number, number, string, string, string]>;
  roads: ReadonlyArray<readonly [string, string, string, string, string, number, number, number, string | null]>;
  vehicles: ReadonlyArray<readonly [string, string, string, string, string, number, number, number, number]>;
  shelters: ReadonlyArray<readonly [string, string, string, string, number, number, number, number, number, number, number, number]>;
  depots: ReadonlyArray<readonly [string, string, string, number, number, number, number]>;
  weather: ReadonlyArray<readonly [string, string, string, number, number, number, number, number]>;
  incidents: ReadonlyArray<readonly [string, string, string, string, string, string, string, number, number, number, number, number]>;
  baselineAvgEta: number;
  baselineOnTimePct: number;
  baselineRouteRisk: number;
}

const SCENARIOS: Record<ScenarioType, ScenarioTemplate> = {
  coastal_cyclone: {
    defaultName: 'Coastal Cyclone Delta (Simulated)',
    sectors: [
      ['sec-a1', 'A1', 'Harbor Ward', 0, 0, 14200, 3100, 'severe', 'outage', 'degraded'],
      ['sec-a2', 'A2', 'Old Port District', 1, 0, 9800, 1850, 'high', 'degraded', 'online'],
      ['sec-b1', 'B1', 'Rivergate Medical Hub', 0, 1, 18500, 5400, 'high', 'degraded', 'online'],
      ['sec-b2', 'B2', 'Central Transit Spine', 1, 1, 22400, 4100, 'moderate', 'online', 'online'],
      ['sec-c1', 'C1', 'Eastwood Heights', 0, 2, 11200, 1900, 'low', 'online', 'online'],
      ['sec-c2', 'C2', 'Northridge Ridgeway', 1, 2, 8900, 1200, 'low', 'online', 'online'],
    ],
    roads: [
      ['road-01', 'sec-a1', 'sec-a2', 'Harbor Causeway', 'blocked', 6, 0.92, 0.88, 'Storm surge debris blockage (Simulated)'],
      ['road-02', 'sec-a1', 'sec-b1', 'Seawall Boulevard', 'flooded', 7, 0.68, 0.72, 'Partial tidal flooding (Simulated)'],
      ['road-03', 'sec-a2', 'sec-b2', 'Dockside Arterial', 'congested', 5, 0.25, 0.35, null],
      ['road-04', 'sec-b1', 'sec-b2', 'Medical Corridor Ave', 'clear', 4, 0.1, 0.15, null],
      ['road-05', 'sec-b1', 'sec-c1', 'Highland Bypass', 'clear', 6, 0.05, 0.12, null],
      ['road-06', 'sec-b2', 'sec-c2', 'Transit Expressway', 'clear', 5, 0.05, 0.1, null],
      ['road-07', 'sec-c1', 'sec-c2', 'Ridgeway Connector', 'clear', 5, 0.02, 0.08, null],
      ['road-08', 'sec-a2', 'sec-c2', 'Outer East Loop', 'congested', 9, 0.18, 0.28, null],
    ],
    vehicles: [
      ['veh-01', 'MED-01', 'ambulance', 'available', 'sec-b2', 520, 260, 4, 92],
      ['veh-02', 'MED-02', 'ambulance', 'available', 'sec-c1', 210, 430, 4, 88],
      ['veh-03', 'SAR-01', 'rescue_truck', 'available', 'sec-b2', 500, 290, 12, 95],
      ['veh-04', 'FIR-01', 'fire_engine', 'available', 'sec-c2', 540, 440, 8, 90],
      ['veh-05', 'SUP-01', 'supply_van', 'available', 'sec-c1', 240, 450, 20, 86],
      ['veh-06', 'BOT-01', 'boat', 'available', 'sec-a2', 510, 110, 10, 94],
      ['veh-07', 'DRN-01', 'drone', 'available', 'sec-b1', 220, 270, 2, 98],
    ],
    shelters: [
      ['shl-01', 'sec-b1', 'Rivergate Civic Shelter', 'open', 450, 210, 40, 16, 86, 82, 180, 240],
      ['shl-02', 'sec-c1', 'Eastwood High School Dome', 'open', 600, 145, 25, 5, 95, 96, 175, 420],
      ['shl-03', 'sec-c2', 'Northridge Relief Center', 'open', 350, 80, 15, 2, 98, 100, 560, 420],
    ],
    depots: [
      ['dep-01', 'sec-c1', 'Eastwood Staging Depot', 1400, 2200, 180, 14],
      ['dep-02', 'sec-b2', 'Central Logistics Vault', 950, 1600, 130, 9],
    ],
    weather: [
      ['wx-a1', 'sec-a1', 'Cyclonic Surge', 112, 74, 1.45, 1.2, 0.91],
      ['wx-a2', 'sec-a2', 'Heavy Gale', 88, 52, 0.75, 2.4, 0.74],
      ['wx-b1', 'sec-b1', 'Squall Line', 68, 38, 0.42, 4.1, 0.56],
      ['wx-b2', 'sec-b2', 'Rain Bands', 54, 24, 0.15, 6.0, 0.36],
      ['wx-c1', 'sec-c1', 'Overcast Gusts', 32, 9, 0.02, 8.5, 0.18],
      ['wx-c2', 'sec-c2', 'Light Rain', 26, 6, 0.0, 9.2, 0.12],
    ],
    incidents: [
      ['inc-01', 'sec-a1', 'Flooded Senior Care Wing', 'Ground-floor storm surge trapped 38 elderly residents with backup generator failing.', 'rescue', 'P1', 'open', 52, 38, 2, 165, 95],
      ['inc-02', 'sec-b1', 'Hospital Dialysis Power Drop', 'Outpatient clinic requires emergency portable medical power and insulin cold-chain kits.', 'medical', 'P1', 'open', 44, 29, 0, 230, 265],
      ['inc-03', 'sec-a2', 'Substation Transformer Arc Fire', 'Windborne debris sparked electrical fire adjacent to coastal warehouse block.', 'fire', 'P2', 'open', 24, 4, 1, 525, 125],
      ['inc-04', 'sec-b2', 'Transit Shelter Water Shortage', 'Temporary neighborhood gathering point low on clean potable water and rations.', 'supply', 'P3', 'open', 95, 18, 0, 505, 275],
    ],
    baselineAvgEta: 28.5,
    baselineOnTimePct: 34.0,
    baselineRouteRisk: 0.78,
  },

  urban_earthquake: {
    defaultName: 'Metro Earthquake & Grid Outage (Simulated)',
    sectors: [
      ['sec-a1', 'A1', 'Civic Core Fault Zone', 0, 0, 26000, 4800, 'severe', 'outage', 'degraded'],
      ['sec-a2', 'A2', 'Foundry Rail Yard', 1, 0, 14500, 2100, 'high', 'outage', 'online'],
      ['sec-b1', 'B1', 'St. Jude Trauma Center', 0, 1, 19200, 6200, 'high', 'degraded', 'online'],
      ['sec-b2', 'B2', 'Midtown Exchange', 1, 1, 21000, 3400, 'moderate', 'degraded', 'online'],
      ['sec-c1', 'C1', 'Westpark Suburb', 0, 2, 12800, 2200, 'low', 'online', 'online'],
      ['sec-c2', 'C2', 'Airfield Staging Zone', 1, 2, 7400, 900, 'low', 'online', 'online'],
    ],
    roads: [
      ['road-01', 'sec-a1', 'sec-a2', 'Civic Viaduct Overpass', 'blocked', 5, 0.0, 0.94, 'Seismic pier shear collapse (Simulated)'],
      ['road-02', 'sec-a1', 'sec-b1', 'Mercy Avenue', 'congested', 6, 0.05, 0.65, 'Fallen facade debris lane restriction (Simulated)'],
      ['road-03', 'sec-a2', 'sec-b2', 'Foundry Boulevard', 'congested', 5, 0.0, 0.42, null],
      ['road-04', 'sec-b1', 'sec-b2', 'University Parkway', 'clear', 4, 0.0, 0.18, null],
      ['road-05', 'sec-b1', 'sec-c1', 'Westpark Arterial', 'clear', 6, 0.0, 0.12, null],
      ['road-06', 'sec-b2', 'sec-c2', 'Airfield Connector', 'clear', 5, 0.0, 0.10, null],
      ['road-07', 'sec-c1', 'sec-c2', 'Perimeter Ring Rd', 'clear', 6, 0.0, 0.08, null],
      ['road-08', 'sec-a2', 'sec-c2', 'East Freight Corridor', 'blocked', 7, 0.0, 0.85, 'Gas main rupture cordon (Simulated)'],
    ],
    vehicles: [
      ['veh-01', 'MED-01', 'ambulance', 'available', 'sec-b1', 210, 265, 4, 91],
      ['veh-02', 'MED-02', 'ambulance', 'available', 'sec-c1', 200, 425, 4, 94],
      ['veh-03', 'SAR-01', 'rescue_truck', 'available', 'sec-b2', 510, 260, 14, 96],
      ['veh-04', 'FIR-01', 'fire_engine', 'available', 'sec-b2', 535, 285, 8, 92],
      ['veh-05', 'SUP-01', 'supply_van', 'available', 'sec-c2', 540, 440, 22, 95],
      ['veh-06', 'SAR-02', 'rescue_truck', 'available', 'sec-c1', 235, 445, 12, 89],
      ['veh-07', 'DRN-01', 'drone', 'available', 'sec-c2', 560, 415, 2, 99],
    ],
    shelters: [
      ['shl-01', 'sec-b1', 'St. Jude Field Triage Tent', 'open', 380, 240, 55, 28, 78, 72, 180, 240],
      ['shl-02', 'sec-c1', 'Westpark Stadium Sanctuary', 'open', 750, 210, 30, 6, 94, 95, 175, 420],
      ['shl-03', 'sec-c2', 'Airfield Hangar Shelter', 'open', 500, 95, 20, 4, 97, 98, 560, 420],
    ],
    depots: [
      ['dep-01', 'sec-c2', 'Airfield Rapid Logistics Hub', 1800, 2600, 240, 22],
      ['dep-02', 'sec-c1', 'Westpark Municipal Depot', 1100, 1700, 140, 10],
    ],
    weather: [
      ['wx-a1', 'sec-a1', 'Dust Plume & Aftershocks', 22, 0, 0.0, 3.2, 0.82],
      ['wx-a2', 'sec-a2', 'Smoke & Haze', 28, 0, 0.0, 4.0, 0.68],
      ['wx-b1', 'sec-b1', 'Dry Aftershock Zone', 18, 0, 0.0, 6.5, 0.55],
      ['wx-b2', 'sec-b2', 'Clear Moderate Haze', 16, 0, 0.0, 7.8, 0.32],
      ['wx-c1', 'sec-c1', 'Clear Calm', 12, 0, 0.0, 9.5, 0.14],
      ['wx-c2', 'sec-c2', 'Clear Calm', 14, 0, 0.0, 9.8, 0.10],
    ],
    incidents: [
      ['inc-01', 'sec-a1', 'Collapsed Apartment Stairwell', 'Multi-story masonry failure trapping 42 residents including pediatric & elderly tenants.', 'rescue', 'P1', 'open', 64, 31, 4, 175, 100],
      ['inc-02', 'sec-a2', 'Rail Yard Chemical & Gas Fire', 'Ruptured industrial manifold igniting storage tanks near residential edge.', 'fire', 'P1', 'open', 38, 12, 2, 520, 115],
      ['inc-03', 'sec-b1', 'ICU Backup Generator Failure', 'Primary transformer offline; hospital surgical wing running on 30-min battery reserve.', 'utility', 'P1', 'open', 75, 58, 0, 225, 260],
      ['inc-04', 'sec-b2', 'Midtown Trauma Overflow', 'Walk-in crush injury patients needing ambulance transfer and trauma kits.', 'medical', 'P2', 'open', 30, 14, 1, 505, 275],
    ],
    baselineAvgEta: 25.0,
    baselineOnTimePct: 38.0,
    baselineRouteRisk: 0.72,
  },

  flash_flood_valley: {
    defaultName: 'Flash Flood Valley Surge (Simulated)',
    sectors: [
      ['sec-a1', 'A1', 'Upper Gorge Village', 0, 0, 6400, 1950, 'severe', 'outage', 'offline'],
      ['sec-a2', 'A2', 'Spillway Basin', 1, 0, 8200, 2100, 'severe', 'outage', 'degraded'],
      ['sec-b1', 'B1', 'Millbridge Town Center', 0, 1, 15400, 3800, 'high', 'degraded', 'online'],
      ['sec-b2', 'B2', 'Riverbend Crossing', 1, 1, 13600, 2700, 'high', 'degraded', 'online'],
      ['sec-c1', 'C1', 'Pinecrest Ridge', 0, 2, 9100, 1400, 'low', 'online', 'online'],
      ['sec-c2', 'C2', 'Highland Command Depot', 1, 2, 7800, 1100, 'low', 'online', 'online'],
    ],
    roads: [
      ['road-01', 'sec-a1', 'sec-a2', 'Gorge Timber Bridge', 'blocked', 7, 0.96, 0.92, 'Bridge washed out by spillway surge (Simulated)'],
      ['road-02', 'sec-a1', 'sec-b1', 'Canyon Creek Road', 'flooded', 8, 0.88, 0.80, 'Rapid canyon runoff 1.3m depth (Simulated)'],
      ['road-03', 'sec-a2', 'sec-b2', 'Lowland Levee Road', 'flooded', 6, 0.74, 0.68, 'Overtopped levee section (Simulated)'],
      ['road-04', 'sec-b1', 'sec-b2', 'Millbridge Span', 'congested', 5, 0.35, 0.42, null],
      ['road-05', 'sec-b1', 'sec-c1', 'Pinecrest Switchback', 'clear', 6, 0.08, 0.15, null],
      ['road-06', 'sec-b2', 'sec-c2', 'Highland Climb Rd', 'clear', 5, 0.05, 0.12, null],
      ['road-07', 'sec-c1', 'sec-c2', 'Summit Ridge Trail', 'clear', 4, 0.02, 0.08, null],
      ['road-08', 'sec-b1', 'sec-c2', 'Valley Bypass East', 'clear', 8, 0.10, 0.18, null],
    ],
    vehicles: [
      ['veh-01', 'BOT-01', 'boat', 'available', 'sec-b1', 210, 260, 12, 95],
      ['veh-02', 'BOT-02', 'boat', 'available', 'sec-b2', 510, 265, 10, 92],
      ['veh-03', 'SAR-01', 'rescue_truck', 'available', 'sec-c1', 200, 425, 12, 94],
      ['veh-04', 'MED-01', 'ambulance', 'available', 'sec-c2', 530, 430, 4, 90],
      ['veh-05', 'SUP-01', 'supply_van', 'available', 'sec-c2', 555, 445, 20, 93],
      ['veh-06', 'DRN-01', 'drone', 'available', 'sec-c1', 235, 440, 2, 98],
      ['veh-07', 'FIR-01', 'fire_engine', 'available', 'sec-b2', 530, 290, 8, 88],
    ],
    shelters: [
      ['shl-01', 'sec-b1', 'Millbridge Civic Hall', 'open', 320, 265, 25, 19, 68, 70, 180, 240],
      ['shl-02', 'sec-c1', 'Pinecrest Ridge Lodge', 'open', 520, 110, 30, 4, 96, 98, 175, 420],
      ['shl-03', 'sec-c2', 'Highland Command Shelter', 'open', 440, 75, 25, 3, 99, 100, 560, 420],
    ],
    depots: [
      ['dep-01', 'sec-c2', 'Highland Central Depot', 1500, 2400, 190, 16],
      ['dep-02', 'sec-c1', 'Pinecrest Forward Cache', 850, 1300, 95, 8],
    ],
    weather: [
      ['wx-a1', 'sec-a1', 'Cloudburst & Torrent', 62, 94, 1.55, 1.4, 0.93],
      ['wx-a2', 'sec-a2', 'Dam Spillway Overflow', 58, 82, 1.32, 1.8, 0.86],
      ['wx-b1', 'sec-b1', 'Heavy Downpour', 46, 56, 0.65, 3.5, 0.64],
      ['wx-b2', 'sec-b2', 'Steady Flood Rain', 42, 48, 0.52, 4.2, 0.58],
      ['wx-c1', 'sec-c1', 'Highland Showers', 28, 14, 0.05, 7.8, 0.22],
      ['wx-c2', 'sec-c2', 'Light Drizzle', 24, 10, 0.02, 8.6, 0.16],
    ],
    incidents: [
      ['inc-01', 'sec-a1', 'Isolated Gorge Schoolhouse', 'Flash flood cut off hillside school with 48 children and staff awaiting boat/air lift.', 'flood', 'P1', 'open', 54, 48, 0, 170, 95],
      ['inc-02', 'sec-a2', 'Submerged Clinic Rooftop Evac', 'Eight patients and two nurses stranded on flooded clinic roof near spillway.', 'medical', 'P1', 'open', 16, 12, 2, 520, 115],
      ['inc-03', 'sec-b1', 'Millbridge Pump Station Outage', 'Rising creek threatening downtown levee pumps; portable generator urgent.', 'utility', 'P2', 'open', 120, 32, 0, 225, 265],
      ['inc-04', 'sec-b2', 'Riverbend Stranded Bus Convoy', 'Evacuee shuttle immobilized in waist-deep water needing swiftwater rescue.', 'rescue', 'P1', 'open', 28, 11, 1, 505, 275],
    ],
    baselineAvgEta: 31.0,
    baselineOnTimePct: 29.0,
    baselineRouteRisk: 0.84,
  },
};

function scopeId(simulationId: string, baseId: string, useRawIds: boolean): string {
  return useRawIds ? baseId : `${simulationId}:${baseId}`;
}

export function getScenarioDefaultName(scenarioType: ScenarioType): string {
  return SCENARIOS[scenarioType].defaultName;
}

export async function seedScenarioRecords(
  db: SqlDatabase,
  simulationId: string,
  scenarioType: ScenarioType,
  options: { useRawIds?: boolean } = {}
): Promise<void> {
  const template = SCENARIOS[scenarioType];
  const raw = options.useRawIds ?? false;
  const sid = (id: string) => scopeId(simulationId, id, raw);

  const insertSector = db.prepare(`
    INSERT INTO sectors (
      id, simulation_id, code, name, grid_x, grid_y,
      population_est, vulnerable_pop_est, hazard_level, power_status, comms_status, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const s of template.sectors) {
    await insertSector.run(sid(s[0]), simulationId, s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9]);
  }

  const insertRoad = db.prepare(`
    INSERT INTO road_segments (
      id, simulation_id, from_sector_id, to_sector_id, name,
      condition, base_time_min, flood_severity, env_risk, blockage_reason, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const r of template.roads) {
    await insertRoad.run(sid(r[0]), simulationId, sid(r[1]), sid(r[2]), r[3], r[4], r[5], r[6], r[7], r[8]);
  }

  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (
      id, simulation_id, callsign, unit_type, status,
      current_sector_id, pos_x, pos_y, capacity, fuel_pct, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const v of template.vehicles) {
    await insertVehicle.run(sid(v[0]), simulationId, v[1], v[2], v[3], sid(v[4]), v[5], v[6], v[7], v[8]);
  }

  const insertShelter = db.prepare(`
    INSERT INTO shelters (
      id, simulation_id, sector_id, name, status,
      capacity_total, occupancy_current, medical_beds_total, medical_beds_used,
      water_pct, power_pct, pos_x, pos_y
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const sh of template.shelters) {
    await insertShelter.run(
      sid(sh[0]),
      simulationId,
      sid(sh[1]),
      sh[2],
      sh[3],
      sh[4],
      sh[5],
      sh[6],
      sh[7],
      sh[8],
      sh[9],
      sh[10],
      sh[11]
    );
  }

  const insertDepot = db.prepare(`
    INSERT INTO supply_depots (
      id, simulation_id, sector_id, name, food_units, water_units, medical_kits, generator_units
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const d of template.depots) {
    await insertDepot.run(sid(d[0]), simulationId, sid(d[1]), d[2], d[3], d[4], d[5], d[6]);
  }

  const insertWeather = db.prepare(`
    INSERT INTO weather_snapshots (
      id, simulation_id, sector_id, condition, wind_kph, rainfall_mm_hr,
      flood_depth_m, visibility_km, severity_index, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const w of template.weather) {
    await insertWeather.run(sid(w[0]), simulationId, sid(w[1]), w[2], w[3], w[4], w[5], w[6], w[7]);
  }

  const insertIncident = db.prepare(`
    INSERT INTO incidents (
      id, simulation_id, sector_id, title, description, category, severity,
      status, people_affected, vulnerable_affected, casualties_est, pos_x, pos_y
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const inc of template.incidents) {
    await insertIncident.run(
      sid(inc[0]),
      simulationId,
      sid(inc[1]),
      inc[2],
      inc[3],
      inc[4],
      inc[5],
      inc[6],
      inc[7],
      inc[8],
      inc[9],
      inc[10],
      inc[11]
    );
  }

  const totalCap = template.shelters.reduce((sum, sh) => sum + sh[4], 0);
  const totalOcc = template.shelters.reduce((sum, sh) => sum + sh[5], 0);
  const initialShelterOccPct = totalCap > 0 ? Math.round((totalOcc / totalCap) * 1000) / 10 : 0;

  await db.prepare(`
    INSERT INTO intervention_snapshots (
      id, simulation_id, snapshot_type, tick_count,
      avg_eta_min, on_time_pct, supply_utilization_pct, supplies_delivered,
      incident_coverage_pct, vulnerable_reached_pct, avg_route_risk,
      shelter_occupancy_pct, initial_incidents_count, is_simulated
    ) VALUES (?, ?, 'before_baseline', 0, ?, ?, 0.0, 0, 0.0, 0.0, ?, ?, ?, 1)
  `).run(
    sid('snap-baseline-01'),
    simulationId,
    template.baselineAvgEta,
    template.baselineOnTimePct,
    template.baselineRouteRisk,
    initialShelterOccPct,
    template.incidents.length
  );

  await db.prepare(`
    INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated)
    VALUES (?, ?, 'info', 'simulation', ?, ?, 1)
  `).run(
    sid(`evt-init-${randomUUID().slice(0, 6)}`),
    simulationId,
    `Simulated scenario "${template.defaultName}" initialized with ${template.sectors.length} sectors, ${template.vehicles.length} fleet units, ${template.shelters.length} shelters, and ${template.incidents.length} open incidents.`,
    JSON.stringify({ scenarioType, source: 'deterministic_seed' })
  );
}

export async function createSimulationFromScenario(
  db: SqlDatabase,
  scenarioType: ScenarioType,
  customName?: string
): Promise<string> {
  const simulationId = `sim-${scenarioType}-${Date.now().toString(36)}-${randomUUID().slice(0, 4)}`;
  const name = customName?.trim() || getScenarioDefaultName(scenarioType);

  await db.transaction(async () => {
    await db.prepare(`
      INSERT INTO simulations (id, name, scenario_type, status, tick_count, speed_multiplier, baseline_captured_at)
      VALUES (?, ?, ?, 'idle', 0, 1, datetime('now'))
    `).run(simulationId, name, scenarioType);

    await seedScenarioRecords(db, simulationId, scenarioType, { useRawIds: false });
  });
  return simulationId;
}

export async function resetSimulationScenario(db: SqlDatabase, simulationId: string): Promise<void> {
  await db.transaction(async () => {
    const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
    const sim = await db
      .prepare(`SELECT id, scenario_type FROM simulations WHERE id = ?${lockSuffix}`)
      .get(simulationId) as { id: string; scenario_type: ScenarioType } | undefined;

    if (!sim) {
      throw new Error(`Simulation "${simulationId}" not found.`);
    }

    const useRawIds = simulationId === 'sim-coastal-cyclone-01';
    // Delete dependent records cleanly in FK-safe order
    await db.prepare('DELETE FROM dispatches WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM dispatch_proposals WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM action_plans WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM agent_decisions WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM event_logs WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM intervention_snapshots WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM incidents WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM weather_snapshots WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM vehicles WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM road_segments WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM shelters WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM supply_depots WHERE simulation_id = ?').run(simulationId);
    await db.prepare('DELETE FROM sectors WHERE simulation_id = ?').run(simulationId);

    await db.prepare(`
      UPDATE simulations
      SET status = 'idle', tick_count = 0, speed_multiplier = 1, baseline_captured_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(simulationId);

    await seedScenarioRecords(db, simulationId, sim.scenario_type, { useRawIds });
  });
}
