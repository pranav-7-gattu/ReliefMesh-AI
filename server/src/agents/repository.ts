import type { SqlDatabase } from '../db/database.js';
import type {
  DispatchProposalRecord,
  IncidentRecord,
  PriorityBreakdown,
  RoadSegmentRecord,
  RoutePath,
  SectorRecord,
  ShelterRecord,
  SupplyAllocation,
  SupplyDepotRecord,
  VehicleRecord,
  WeatherSnapshotRecord,
} from '@reliefmesh/shared';
import type { MeshContext } from './types.js';

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function loadMeshContext(
  db: SqlDatabase,
  simulationId: string,
  cycleId: string,
  nowMs = Date.now()
): Promise<MeshContext> {
  const simExists = await db
    .prepare('SELECT id FROM simulations WHERE id = ?')
    .get(simulationId) as { id: string } | undefined;

  if (!simExists) {
    throw new Error(`Simulation "${simulationId}" not found.`);
  }

  const sectorRows = await db
    .prepare('SELECT * FROM sectors WHERE simulation_id = ? ORDER BY code ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const sectors: SectorRecord[] = sectorRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    code: String(r.code),
    name: String(r.name),
    gridX: Number(r.grid_x),
    gridY: Number(r.grid_y),
    populationEst: Number(r.population_est),
    vulnerablePopEst: Number(r.vulnerable_pop_est),
    hazardLevel: r.hazard_level as SectorRecord['hazardLevel'],
    powerStatus: r.power_status as SectorRecord['powerStatus'],
    commsStatus: r.comms_status as SectorRecord['commsStatus'],
    isSimulated: Number(r.is_simulated) === 1,
  }));

  const incidentRows = await db
    .prepare('SELECT * FROM incidents WHERE simulation_id = ? ORDER BY created_at ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const incidents: IncidentRecord[] = incidentRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    sectorId: String(r.sector_id),
    title: String(r.title),
    description: String(r.description),
    category: r.category as IncidentRecord['category'],
    severity: r.severity as IncidentRecord['severity'],
    status: r.status as IncidentRecord['status'],
    peopleAffected: Number(r.people_affected),
    vulnerableAffected: Number(r.vulnerable_affected),
    casualtiesEst: Number(r.casualties_est),
    priorityScore: Number(r.priority_score),
    priorityBreakdown: parseJson<PriorityBreakdown | null>(
      (r.priority_breakdown_json as string | null) ?? null,
      null
    ),
    posX: Number(r.pos_x),
    posY: Number(r.pos_y),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
  }));

  const roadRows = await db
    .prepare('SELECT * FROM road_segments WHERE simulation_id = ? ORDER BY id ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const roads: RoadSegmentRecord[] = roadRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    fromSectorId: String(r.from_sector_id),
    toSectorId: String(r.to_sector_id),
    name: String(r.name),
    condition: r.condition as RoadSegmentRecord['condition'],
    baseTimeMin: Number(r.base_time_min),
    floodSeverity: Number(r.flood_severity),
    envRisk: Number(r.env_risk),
    blockageReason: r.blockage_reason ? String(r.blockage_reason) : null,
    isSimulated: Number(r.is_simulated) === 1,
    updatedAt: String(r.updated_at),
  }));

  const vehicleRows = await db
    .prepare('SELECT * FROM vehicles WHERE simulation_id = ? ORDER BY callsign ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const vehicles: VehicleRecord[] = vehicleRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    callsign: String(r.callsign),
    unitType: r.unit_type as VehicleRecord['unitType'],
    status: r.status as VehicleRecord['status'],
    currentSectorId: String(r.current_sector_id),
    posX: Number(r.pos_x),
    posY: Number(r.pos_y),
    capacity: Number(r.capacity),
    fuelPct: Number(r.fuel_pct),
    assignedIncidentId: r.assigned_incident_id ? String(r.assigned_incident_id) : null,
    route: parseJson<RoutePath | null>((r.route_json as string | null) ?? null, null),
    isSimulated: Number(r.is_simulated) === 1,
    updatedAt: String(r.updated_at),
  }));

  const shelterRows = await db
    .prepare('SELECT * FROM shelters WHERE simulation_id = ? ORDER BY id ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const shelters: ShelterRecord[] = shelterRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    sectorId: String(r.sector_id),
    name: String(r.name),
    status: r.status as ShelterRecord['status'],
    capacityTotal: Number(r.capacity_total),
    occupancyCurrent: Number(r.occupancy_current),
    medicalBedsTotal: Number(r.medical_beds_total),
    medicalBedsUsed: Number(r.medical_beds_used),
    waterPct: Number(r.water_pct),
    powerPct: Number(r.power_pct),
    posX: Number(r.pos_x),
    posY: Number(r.pos_y),
    updatedAt: String(r.updated_at),
  }));

  const depotRows = await db
    .prepare('SELECT * FROM supply_depots WHERE simulation_id = ? ORDER BY id ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const depots: SupplyDepotRecord[] = depotRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    sectorId: String(r.sector_id),
    name: String(r.name),
    foodUnits: Number(r.food_units),
    waterUnits: Number(r.water_units),
    medicalKits: Number(r.medical_kits),
    generatorUnits: Number(r.generator_units),
    updatedAt: String(r.updated_at),
  }));

  const weatherRows = await db
    .prepare('SELECT * FROM weather_snapshots WHERE simulation_id = ? ORDER BY sector_id ASC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const weather: WeatherSnapshotRecord[] = weatherRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    sectorId: String(r.sector_id),
    condition: String(r.condition),
    windKph: Number(r.wind_kph),
    rainfallMmHr: Number(r.rainfall_mm_hr),
    floodDepthM: Number(r.flood_depth_m),
    visibilityKm: Number(r.visibility_km),
    severityIndex: Number(r.severity_index),
    isSimulated: Number(r.is_simulated) === 1,
    recordedAt: String(r.recorded_at),
  }));

  const proposalRows = await db
    .prepare('SELECT * FROM dispatch_proposals WHERE simulation_id = ? ORDER BY created_at DESC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const existingProposals: DispatchProposalRecord[] = proposalRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    cycleId: String(r.cycle_id),
    incidentId: String(r.incident_id),
    vehicleId: String(r.vehicle_id),
    shelterId: r.shelter_id ? String(r.shelter_id) : null,
    supplyAllocation: parseJson<SupplyAllocation | null>(
      (r.supply_allocation_json as string | null) ?? null,
      null
    ),
    selectedRoute: parseJson<RoutePath>(String(r.selected_route_json), {
      mode: 'ground',
      sectorIds: [],
      steps: [],
      totalTimeMin: 0,
      totalRiskScore: 0,
      isFeasible: false,
    }),
    alternativeRoute: parseJson<RoutePath | null>(
      (r.alternative_route_json as string | null) ?? null,
      null
    ),
    etaMin: Number(r.eta_min),
    routeRiskScore: Number(r.route_risk_score),
    safetyExplanation: String(r.safety_explanation),
    priorityScore: Number(r.priority_score),
    status: r.status as DispatchProposalRecord['status'],
    rejectionReason: r.rejection_reason ? String(r.rejection_reason) : null,
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    createdAt: String(r.created_at),
  }));

  const activeDispatchRows = await db
    .prepare(
      "SELECT incident_id FROM dispatches WHERE simulation_id = ? AND status IN ('en_route', 'arrived')"
    )
    .all(simulationId) as Array<{ incident_id: string }>;

  const activeDispatchIncidentIds = new Set(activeDispatchRows.map((d) => d.incident_id));

  const rejectedPairings = new Set(
    existingProposals
      .filter((p) => p.status === 'rejected')
      .map((p) => `${p.incidentId}:${p.vehicleId}`)
  );

  return {
    simulationId,
    cycleId,
    nowMs,
    nowIso: new Date(nowMs).toISOString(),
    sectors,
    incidents,
    roads,
    vehicles,
    shelters,
    depots,
    weather,
    existingProposals,
    activeDispatchIncidentIds,
    rejectedPairings,
    routeEvaluations: new Map(),
    candidateProposals: [],
    shelterRecommendations: [],
    conflictsResolved: [],
    expiredProposalIds: [],
    decisions: [],
    events: [],
  };
}
