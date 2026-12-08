import type { SqlDatabase } from '../db/database.js';
import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  ConflictResolutionItem,
  DashboardKPIs,
  DashboardSnapshotResponse,
  DispatchRecord,
  EventLogRecord,
  RoutePath,
} from '@reliefmesh/shared';
import { loadMeshContext } from '../agents/repository.js';
import { mapSimulationRow } from '../simulation/engine.js';

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function resolveActiveSimulationId(db: SqlDatabase, requestedId?: string): Promise<string> {
  if (requestedId) {
    const found = await db
      .prepare('SELECT id FROM simulations WHERE id = ?')
      .get(requestedId) as { id: string } | undefined;
    if (!found) {
      throw new Error(`Simulation "${requestedId}" not found.`);
    }
    return found.id;
  }

  const first = await db
    .prepare('SELECT id FROM simulations ORDER BY created_at ASC LIMIT 1')
    .get() as { id: string } | undefined;
  if (!first) {
    throw new Error('No simulations initialized.');
  }
  return first.id;
}

export async function getDashboardSnapshot(
  db: SqlDatabase,
  requestedSimulationId?: string
): Promise<DashboardSnapshotResponse> {
  const simulationId = await resolveActiveSimulationId(db, requestedSimulationId);
  const simRow = await db
    .prepare('SELECT * FROM simulations WHERE id = ?')
    .get(simulationId) as Record<string, unknown>;
  const simulation = mapSimulationRow(simRow);

  const ctx = await loadMeshContext(db, simulationId, 'snapshot');

  const dispatchRows = await db
    .prepare('SELECT * FROM dispatches WHERE simulation_id = ? ORDER BY created_at DESC')
    .all(simulationId) as Array<Record<string, unknown>>;

  const dispatches: DispatchRecord[] = dispatchRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    proposalId: r.proposal_id ? String(r.proposal_id) : null,
    incidentId: String(r.incident_id),
    vehicleId: String(r.vehicle_id),
    shelterId: r.shelter_id ? String(r.shelter_id) : null,
    route: parseJson<RoutePath>(String(r.route_json), {
      mode: 'ground',
      sectorIds: [],
      steps: [],
      totalTimeMin: 0,
      totalRiskScore: 0,
      isFeasible: false,
    }),
    etaMin: Number(r.eta_min),
    routeRiskScore: Number(r.route_risk_score),
    status: r.status as DispatchRecord['status'],
    approvedBy: String(r.approved_by),
    createdAt: String(r.created_at),
    completedAt: r.completed_at ? String(r.completed_at) : null,
  }));

  const planRow = await db
    .prepare('SELECT * FROM action_plans WHERE simulation_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(simulationId) as Record<string, unknown> | undefined;

  const latestActionPlan: ActionPlanRecord | null = planRow
    ? {
        id: String(planRow.id),
        simulationId: String(planRow.simulation_id),
        cycleId: String(planRow.cycle_id),
        summary: String(planRow.summary),
        conflictsDetectedCount: Number(planRow.conflicts_detected_count),
        conflictsResolved: parseJson<ConflictResolutionItem[]>(
          String(planRow.conflicts_resolved_json),
          []
        ),
        proposalsCreatedCount: Number(planRow.proposals_created_count),
        isSimulated: Number(planRow.is_simulated) === 1,
        createdAt: String(planRow.created_at),
      }
    : null;

  const decisionRows = await db
    .prepare('SELECT * FROM agent_decisions WHERE simulation_id = ? ORDER BY created_at DESC, stage_order ASC LIMIT 30')
    .all(simulationId) as Array<Record<string, unknown>>;

  const recentDecisions: AgentDecisionRecord[] = decisionRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    cycleId: String(r.cycle_id),
    agentName: r.agent_name as AgentDecisionRecord['agentName'],
    stageOrder: Number(r.stage_order),
    targetType: String(r.target_type),
    targetId: String(r.target_id),
    decisionSummary: String(r.decision_summary),
    rationale: String(r.rationale),
    confidence: Number(r.confidence),
    inputsJson: parseJson<Record<string, unknown>>(String(r.inputs_json), {}),
    outputsJson: parseJson<Record<string, unknown>>(String(r.outputs_json), {}),
    isSimulated: Number(r.is_simulated) === 1,
    createdAt: String(r.created_at),
  }));

  const eventRows = await db
    .prepare('SELECT * FROM event_logs WHERE simulation_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(simulationId) as Array<Record<string, unknown>>;

  const recentEvents: EventLogRecord[] = eventRows.map((r) => ({
    id: String(r.id),
    simulationId: String(r.simulation_id),
    level: r.level as EventLogRecord['level'],
    category: String(r.category),
    message: String(r.message),
    metadataJson: parseJson<Record<string, unknown>>(String(r.metadata_json), {}),
    isSimulated: Number(r.is_simulated) === 1,
    createdAt: String(r.created_at),
  }));

  const activeDispatches = dispatches.filter((d) => d.status === 'en_route' || d.status === 'arrived');
  const totalShelterCap = ctx.shelters.reduce((sum, s) => sum + s.capacityTotal, 0);
  const totalShelterOcc = ctx.shelters.reduce((sum, s) => sum + s.occupancyCurrent, 0);

  const kpis: DashboardKPIs = {
    totalIncidents: ctx.incidents.length,
    openIncidents: ctx.incidents.filter((i) => i.status !== 'resolved').length,
    criticalP1Count: ctx.incidents.filter((i) => i.status !== 'resolved' && i.severity === 'P1').length,
    resolvedIncidents: ctx.incidents.filter((i) => i.status === 'resolved').length,
    pendingProposalsCount: ctx.existingProposals.filter((p) => p.status === 'pending_approval').length,
    activeDispatchesCount: activeDispatches.length,
    availableVehiclesCount: ctx.vehicles.filter((v) => v.status === 'available').length,
    totalVehiclesCount: ctx.vehicles.length,
    blockedRoadsCount: ctx.roads.filter((r) => r.condition === 'blocked').length,
    avgEtaMin:
      activeDispatches.length > 0
        ? Math.round(
            (activeDispatches.reduce((sum, d) => sum + d.etaMin, 0) / activeDispatches.length) * 10
          ) / 10
        : 0,
    shelterOccupancyPct:
      totalShelterCap > 0 ? Math.round((totalShelterOcc / totalShelterCap) * 1000) / 10 : 0,
    totalSupplyUnits: ctx.depots.reduce(
      (sum, d) => sum + d.foodUnits + d.waterUnits + d.medicalKits + d.generatorUnits,
      0
    ),
  };

  return {
    simulation,
    kpis,
    sectors: ctx.sectors,
    incidents: ctx.incidents,
    roads: ctx.roads,
    vehicles: ctx.vehicles,
    shelters: ctx.shelters,
    depots: ctx.depots,
    weather: ctx.weather,
    proposals: ctx.existingProposals,
    dispatches,
    latestActionPlan,
    recentDecisions,
    recentEvents,
    isSimulated: true,
  };
}
