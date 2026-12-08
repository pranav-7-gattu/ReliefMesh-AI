import type {
  RoadCondition,
  RoadSegmentRecord,
  RouteEvaluation,
  RoutePath,
  RouteStep,
  SectorRecord,
  VehicleType,
  WeatherSnapshotRecord,
} from '@reliefmesh/shared';
import type { MeshContext } from './types.js';

const CONDITION_MULTIPLIER: Record<RoadCondition, number> = {
  clear: 1.0,
  congested: 1.45,
  flooded: 2.3,
  blocked: Number.POSITIVE_INFINITY,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getRouteMode(unitType: VehicleType): RoutePath['mode'] {
  if (unitType === 'boat') return 'boat';
  if (unitType === 'drone') return 'drone';
  return 'ground';
}

function computeEdgeWeight(
  road: RoadSegmentRecord,
  unitType: VehicleType,
  riskAware: boolean
): { feasible: boolean; cost: number; timeMin: number; edgeRisk: number } {
  const mode = getRouteMode(unitType);

  if (mode === 'drone') {
    const timeMin = round2(road.baseTimeMin * 0.65);
    const edgeRisk = round2(road.envRisk * 0.35);
    return {
      feasible: true,
      cost: riskAware ? timeMin + edgeRisk * 6 : timeMin,
      timeMin,
      edgeRisk,
    };
  }

  // Ground vehicles and boats never traverse hard debris-blocked corridors
  if (road.condition === 'blocked') {
    return { feasible: false, cost: Number.POSITIVE_INFINITY, timeMin: Number.POSITIVE_INFINITY, edgeRisk: 1 };
  }

  if (mode === 'boat') {
    // Boats traverse flooded corridors efficiently, and slower/riskier on dry congested roads
    const mult = road.condition === 'flooded' ? 0.95 : road.condition === 'congested' ? 1.6 : 1.25;
    const timeMin = round2(road.baseTimeMin * mult);
    const edgeRisk = round2(road.floodSeverity * 0.15 + road.envRisk * 0.45);
    return {
      feasible: true,
      cost: riskAware ? timeMin + edgeRisk * 10 : timeMin,
      timeMin,
      edgeRisk,
    };
  }

  // Light ground units cannot safely enter deep flooding (>= 0.85)
  if ((unitType === 'ambulance' || unitType === 'supply_van') && road.floodSeverity >= 0.85) {
    return { feasible: false, cost: Number.POSITIVE_INFINITY, timeMin: Number.POSITIVE_INFINITY, edgeRisk: 1 };
  }

  const mult = CONDITION_MULTIPLIER[road.condition];
  const timeMin = round2(road.baseTimeMin * mult);
  const edgeRisk = round2(road.floodSeverity * 0.6 + road.envRisk * 0.4);
  const riskPenalty = riskAware ? road.floodSeverity * 22 + road.envRisk * 14 : 0;

  return {
    feasible: true,
    // When riskAware is false, route minimizes nominal baseTimeMin (unaware of flood/hazard risk)
    cost: riskAware ? round2(timeMin + riskPenalty) : road.baseTimeMin,
    timeMin,
    edgeRisk,
  };
}

/**
 * Pure Dijkstra shortest-path solver over the simulated sector road network.
 */
export function findRouteDijkstra(params: {
  fromSectorId: string;
  toSectorId: string;
  unitType: VehicleType;
  sectors: SectorRecord[];
  roads: RoadSegmentRecord[];
  weather?: WeatherSnapshotRecord[];
  riskAware: boolean;
}): RoutePath {
  const mode = getRouteMode(params.unitType);

  if (params.fromSectorId === params.toSectorId) {
    return {
      mode,
      sectorIds: [params.fromSectorId],
      steps: [],
      totalTimeMin: 0,
      totalRiskScore: 0,
      isFeasible: true,
    };
  }

  // Drones can fly direct aerial corridors between any two sectors
  if (mode === 'drone') {
    const sectorMap = new Map(params.sectors.map((s) => [s.id, s]));
    const fromSec = sectorMap.get(params.fromSectorId);
    const toSec = sectorMap.get(params.toSectorId);
    if (!fromSec || !toSec) {
      return { mode, sectorIds: [], steps: [], totalTimeMin: 0, totalRiskScore: 1, isFeasible: false };
    }
    const gridDist = Math.hypot(toSec.gridX - fromSec.gridX, toSec.gridY - fromSec.gridY);
    const wxTo = params.weather?.find((w) => w.sectorId === params.toSectorId);
    const windPenalty = wxTo ? Math.min(2.5, wxTo.windKph / 60) : 0.4;
    const visRisk = wxTo ? Math.max(0, 1 - wxTo.visibilityKm / 10) * 0.4 : 0.1;
    const aerialTime = round2(Math.max(2, gridDist * 3.2 + windPenalty));
    const edgeRisk = round2(Math.min(1, 0.12 + visRisk + (wxTo?.severityIndex ?? 0.2) * 0.25));

    return {
      mode: 'drone',
      sectorIds: [params.fromSectorId, params.toSectorId],
      steps: [
        {
          fromSectorId: params.fromSectorId,
          toSectorId: params.toSectorId,
          roadSegmentId: null,
          roadName: `Aerial Corridor ${fromSec.code}->${toSec.code} [SIMULATED]`,
          condition: 'aerial',
          estimatedTimeMin: aerialTime,
          edgeRisk,
        },
      ],
      totalTimeMin: aerialTime,
      totalRiskScore: edgeRisk,
      isFeasible: true,
    };
  }

  // Build undirected adjacency list
  const adjacency = new Map<
    string,
    Array<{
      neighborId: string;
      road: RoadSegmentRecord;
      cost: number;
      timeMin: number;
      edgeRisk: number;
    }>
  >();

  for (const sector of params.sectors) {
    adjacency.set(sector.id, []);
  }

  for (const road of params.roads) {
    const w = computeEdgeWeight(road, params.unitType, params.riskAware);
    if (!w.feasible) continue;

    adjacency.get(road.fromSectorId)?.push({
      neighborId: road.toSectorId,
      road,
      cost: w.cost,
      timeMin: w.timeMin,
      edgeRisk: w.edgeRisk,
    });
    adjacency.get(road.toSectorId)?.push({
      neighborId: road.fromSectorId,
      road,
      cost: w.cost,
      timeMin: w.timeMin,
      edgeRisk: w.edgeRisk,
    });
  }

  const dist = new Map<string, number>();
  const timeAccum = new Map<string, number>();
  const riskAccum = new Map<string, number>();
  const prev = new Map<
    string,
    { sectorId: string; road: RoadSegmentRecord; timeMin: number; edgeRisk: number } | null
  >();
  const unvisited = new Set<string>();

  for (const s of params.sectors) {
    dist.set(s.id, Number.POSITIVE_INFINITY);
    timeAccum.set(s.id, Number.POSITIVE_INFINITY);
    riskAccum.set(s.id, 0);
    prev.set(s.id, null);
    unvisited.add(s.id);
  }
  dist.set(params.fromSectorId, 0);
  timeAccum.set(params.fromSectorId, 0);

  while (unvisited.size > 0) {
    let current: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Number.POSITIVE_INFINITY;
      if (d < bestCost) {
        bestCost = d;
        current = id;
      }
    }

    if (current === null || bestCost === Number.POSITIVE_INFINITY) {
      break;
    }
    if (current === params.toSectorId) {
      break;
    }
    unvisited.delete(current);

    for (const edge of adjacency.get(current) ?? []) {
      if (!unvisited.has(edge.neighborId)) continue;
      const alt = bestCost + edge.cost;
      if (alt < (dist.get(edge.neighborId) ?? Number.POSITIVE_INFINITY)) {
        dist.set(edge.neighborId, alt);
        timeAccum.set(edge.neighborId, (timeAccum.get(current) ?? 0) + edge.timeMin);
        riskAccum.set(edge.neighborId, (riskAccum.get(current) ?? 0) + edge.edgeRisk);
        prev.set(edge.neighborId, {
          sectorId: current,
          road: edge.road,
          timeMin: edge.timeMin,
          edgeRisk: edge.edgeRisk,
        });
      }
    }
  }

  if ((dist.get(params.toSectorId) ?? Number.POSITIVE_INFINITY) === Number.POSITIVE_INFINITY) {
    return {
      mode,
      sectorIds: [],
      steps: [],
      totalTimeMin: 0,
      totalRiskScore: 1,
      isFeasible: false,
    };
  }

  const sectorIds: string[] = [];
  const steps: RouteStep[] = [];
  let cursor: string | null = params.toSectorId;

  while (cursor) {
    sectorIds.unshift(cursor);
    const link = prev.get(cursor);
    if (!link) break;
    steps.unshift({
      fromSectorId: link.sectorId,
      toSectorId: cursor,
      roadSegmentId: link.road.id,
      roadName: link.road.name,
      condition: link.road.condition,
      estimatedTimeMin: link.timeMin,
      edgeRisk: link.edgeRisk,
    });
    cursor = link.sectorId;
  }

  const avgStepRisk =
    steps.length > 0
      ? round2(steps.reduce((acc, st) => acc + st.edgeRisk, 0) / steps.length)
      : 0;

  return {
    mode,
    sectorIds,
    steps,
    totalTimeMin: round2(timeAccum.get(params.toSectorId) ?? 0),
    totalRiskScore: avgStepRisk,
    isFeasible: true,
  };
}

export function evaluateRouteWithAlternative(params: {
  fromSectorId: string;
  toSectorId: string;
  unitType: VehicleType;
  sectors: SectorRecord[];
  roads: RoadSegmentRecord[];
  weather?: WeatherSnapshotRecord[];
}): RouteEvaluation {
  const safestRoute = findRouteDijkstra({ ...params, riskAware: true });
  const fastestAlternative = findRouteDijkstra({ ...params, riskAware: false });

  if (!safestRoute.isFeasible) {
    return {
      safestRoute,
      fastestAlternative: null,
      safetyExplanation: `No feasible ${getRouteMode(params.unitType)} route exists because connecting corridors are blocked or impassable [SIMULATED].`,
    };
  }

  if (safestRoute.steps.length === 0) {
    return {
      safestRoute,
      fastestAlternative: null,
      safetyExplanation: 'Unit is already staged inside target sector; zero transit exposure [SIMULATED].',
    };
  }

  const blockedNames = params.roads
    .filter((r) => r.condition === 'blocked')
    .map((r) => r.name);

  const samePath =
    fastestAlternative.isFeasible &&
    fastestAlternative.steps.map((s) => s.roadSegmentId).join(',') ===
      safestRoute.steps.map((s) => s.roadSegmentId).join(',');

  if (!fastestAlternative.isFeasible || samePath) {
    const pathNames = safestRoute.steps.map((s) => s.roadName).join(' -> ');
    const avoidedNote =
      safestRoute.mode === 'drone'
        ? 'Aerial corridor bypasses all ground road blockages and flooding.'
        : blockedNames.length > 0
          ? `Excluded blocked corridor(s): ${blockedNames.join(', ')}.`
          : 'No lower-risk or faster alternative exists.';
    return {
      safestRoute,
      fastestAlternative: null,
      safetyExplanation: `Selected ${safestRoute.mode} route via ${pathNames} (${safestRoute.totalTimeMin} min, risk ${safestRoute.totalRiskScore}). ${avoidedNote} [SIMULATED]`,
    };
  }

  const timeDelta = round2(safestRoute.totalTimeMin - fastestAlternative.totalTimeMin);
  const riskDropPct =
    fastestAlternative.totalRiskScore > 0
      ? Math.round(
          ((fastestAlternative.totalRiskScore - safestRoute.totalRiskScore) /
            fastestAlternative.totalRiskScore) *
            100
        )
      : 0;

  const safeNames = safestRoute.steps.map((s) => s.roadName).join(' -> ');
  const fastNames = fastestAlternative.steps.map((s) => s.roadName).join(' -> ');

  return {
    safestRoute,
    fastestAlternative,
    safetyExplanation: `Selected safer route (${safeNames}, risk ${safestRoute.totalRiskScore}) over faster/riskier alternative (${fastNames}, risk ${fastestAlternative.totalRiskScore}), reducing route hazard risk by ${Math.max(0, riskDropPct)}% (${timeDelta >= 0 ? '+' : ''}${timeDelta} min) [SIMULATED].`,
  };
}

/**
 * Stage 3 — Risk-Aware Routing Agent
 * Precomputes and logs safest vs fastest routes for available units toward active incidents.
 */
export function runRoutingAgent(ctx: MeshContext): void {
  const unresolved = ctx.incidents.filter((i) => i.status !== 'resolved');
  const availableUnits = ctx.vehicles.filter((v) => v.status === 'available');

  for (const incident of unresolved) {
    for (const vehicle of availableUnits) {
      const key = `${vehicle.currentSectorId}:${incident.sectorId}:${vehicle.unitType}`;
      if (!ctx.routeEvaluations.has(key)) {
        const evaluation = evaluateRouteWithAlternative({
          fromSectorId: vehicle.currentSectorId,
          toSectorId: incident.sectorId,
          unitType: vehicle.unitType,
          sectors: ctx.sectors,
          roads: ctx.roads,
          weather: ctx.weather,
        });
        ctx.routeEvaluations.set(key, evaluation);
      }
    }

    // Record summary routing decision for top-priority incident visibility
    const sampleKeys = availableUnits
      .map((v) => ({
        vehicle: v,
        evalResult: ctx.routeEvaluations.get(`${v.currentSectorId}:${incident.sectorId}:${v.unitType}`),
      }))
      .filter((x) => x.evalResult && x.evalResult.safestRoute.isFeasible)
      .sort((a, b) => a.evalResult!.safestRoute.totalTimeMin - b.evalResult!.safestRoute.totalTimeMin);

    const best = sampleKeys[0];
    ctx.decisions.push({
      agentName: 'RoutingAgent',
      stageOrder: 3,
      targetType: 'incident',
      targetId: incident.id,
      decisionSummary: best
        ? `Best feasible route for "${incident.title}" via ${best.vehicle.callsign} (${best.evalResult!.safestRoute.totalTimeMin} min) [SIMULATED]`
        : `No feasible ground/boat route found for "${incident.title}"; aerial drone or road clearance needed [SIMULATED]`,
      rationale: best
        ? best.evalResult!.safetyExplanation
        : 'All connecting corridors are blocked or impassable for available surface units.',
      confidence: best ? 0.94 : 0.72,
      inputsJson: {
        targetSectorId: incident.sectorId,
        blockedRoads: ctx.roads.filter((r) => r.condition === 'blocked').map((r) => r.id),
      },
      outputsJson: {
        feasibleOptions: sampleKeys.length,
        bestVehicleId: best?.vehicle.id ?? null,
        etaMin: best?.evalResult?.safestRoute.totalTimeMin ?? null,
      },
    });
  }
}
