import type { IncidentCategory, SupplyAllocation, SupplyDepotRecord, VehicleType } from '@reliefmesh/shared';
import { evaluateRouteWithAlternative } from './routingAgent.js';
import type { CandidateProposal, MeshContext } from './types.js';

const CATEGORY_UNIT_PREFERENCE: Record<IncidentCategory, VehicleType[]> = {
  medical: ['ambulance', 'drone', 'rescue_truck', 'boat'],
  rescue: ['rescue_truck', 'boat', 'ambulance', 'fire_engine'],
  fire: ['fire_engine', 'rescue_truck', 'drone'],
  flood: ['boat', 'rescue_truck', 'drone', 'ambulance'],
  utility: ['rescue_truck', 'supply_van', 'drone'],
  supply: ['supply_van', 'drone', 'rescue_truck'],
};

function selectSupplyNeed(category: IncidentCategory, peopleAffected: number): {
  foodUnits: number;
  waterUnits: number;
  medicalKits: number;
  generatorUnits: number;
} | null {
  if (category === 'supply') {
    return {
      foodUnits: Math.max(20, Math.min(120, peopleAffected)),
      waterUnits: Math.max(40, Math.min(200, peopleAffected * 2)),
      medicalKits: 5,
      generatorUnits: 0,
    };
  }
  if (category === 'medical') {
    return {
      foodUnits: 0,
      waterUnits: 15,
      medicalKits: Math.max(8, Math.min(40, Math.ceil(peopleAffected * 0.4))),
      generatorUnits: 1,
    };
  }
  if (category === 'utility') {
    return {
      foodUnits: 0,
      waterUnits: 10,
      medicalKits: 2,
      generatorUnits: 1,
    };
  }
  return null;
}

function findMatchingDepot(
  depots: SupplyDepotRecord[],
  preferredSectorId: string,
  need: { foodUnits: number; waterUnits: number; medicalKits: number; generatorUnits: number }
): SupplyAllocation | null {
  const viable = depots
    .filter(
      (d) =>
        d.foodUnits >= need.foodUnits &&
        d.waterUnits >= need.waterUnits &&
        d.medicalKits >= need.medicalKits &&
        d.generatorUnits >= need.generatorUnits
    )
    .sort((a, b) => {
      const aLocal = a.sectorId === preferredSectorId ? 0 : 1;
      const bLocal = b.sectorId === preferredSectorId ? 0 : 1;
      return aLocal - bLocal || b.waterUnits - a.waterUnits;
    });

  const chosen = viable[0];
  if (!chosen) return null;

  return {
    depotId: chosen.id,
    depotName: chosen.name,
    ...need,
  };
}

/**
 * Stage 4 — Resource & Dispatch Agent
 * Matches prioritized incidents with available vehicles & depot supplies.
 * Generates candidate proposals ONLY (never creates live dispatches).
 */
export function runDispatchAgent(ctx: MeshContext): void {
  const validPendingIncidentIds = new Set(
    ctx.existingProposals
      .filter((p) => {
        if (p.status !== 'pending_approval') return false;
        const vehicle = ctx.vehicles.find((v) => v.id === p.vehicleId);
        const incident = ctx.incidents.find((i) => i.id === p.incidentId);
        if (!vehicle || vehicle.status !== 'available') return false;
        if (!incident || incident.status === 'resolved') return false;
        // Check if any step in existing pending route became blocked
        const blockedIds = new Set(ctx.roads.filter((r) => r.condition === 'blocked').map((r) => r.id));
        const usesBlocked = p.selectedRoute.steps.some(
          (st) => st.roadSegmentId && blockedIds.has(st.roadSegmentId)
        );
        return !usesBlocked;
      })
      .map((p) => p.incidentId)
  );

  for (const incident of ctx.incidents) {
    if (incident.status === 'resolved') continue;
    if (ctx.activeDispatchIncidentIds.has(incident.id)) continue;
    if (validPendingIncidentIds.has(incident.id)) continue;

    const preferences = CATEGORY_UNIT_PREFERENCE[incident.category];
    const candidates: CandidateProposal[] = [];

    for (const vehicle of ctx.vehicles) {
      if (vehicle.status !== 'available') continue;
      if (vehicle.fuelPct < 20) continue;
      if (ctx.rejectedPairings.has(`${incident.id}:${vehicle.id}`)) continue;

      const prefIndex = preferences.indexOf(vehicle.unitType);
      if (prefIndex === -1) continue;

      const key = `${vehicle.currentSectorId}:${incident.sectorId}:${vehicle.unitType}`;
      const routeEval =
        ctx.routeEvaluations.get(key) ??
        evaluateRouteWithAlternative({
          fromSectorId: vehicle.currentSectorId,
          toSectorId: incident.sectorId,
          unitType: vehicle.unitType,
          sectors: ctx.sectors,
          roads: ctx.roads,
          weather: ctx.weather,
        });

      if (!routeEval.safestRoute.isFeasible) continue;

      const need = selectSupplyNeed(incident.category, incident.peopleAffected);
      const supplyAllocation = need ? findMatchingDepot(ctx.depots, vehicle.currentSectorId, need) : null;
      if (need && !supplyAllocation) {
        // Still allow proposal if rescue unit is purely responding, unless category is pure supply
        if (incident.category === 'supply') continue;
      }

      const typeFitScore = (preferences.length - prefIndex) * 25;
      const capacityFit = vehicle.capacity >= Math.min(10, incident.peopleAffected) ? 15 : 6;
      const etaPenalty = routeEval.safestRoute.totalTimeMin * 1.5;
      const riskPenalty = routeEval.safestRoute.totalRiskScore * 20;
      const matchScore = Math.round((typeFitScore + capacityFit + vehicle.fuelPct * 0.1 - etaPenalty - riskPenalty) * 100) / 100;

      candidates.push({
        incidentId: incident.id,
        vehicleId: vehicle.id,
        shelterId: null,
        supplyAllocation,
        routeEval,
        priorityScore: incident.priorityScore,
        matchScore,
        rationale: `Matched ${vehicle.callsign} (${vehicle.unitType}, fuel ${vehicle.fuelPct}%, cap ${vehicle.capacity}) with ETA ${routeEval.safestRoute.totalTimeMin} min${supplyAllocation ? ` + supplies from ${supplyAllocation.depotName}` : ''}.`,
      });
    }

    candidates.sort((a, b) => b.matchScore - a.matchScore);
    const chosen = candidates[0];

    if (chosen) {
      // Push top local match (note: multiple incidents may pick the same unit, resolved in Stage 6!)
      ctx.candidateProposals.push(chosen);
      ctx.decisions.push({
        agentName: 'DispatchAgent',
        stageOrder: 4,
        targetType: 'incident',
        targetId: incident.id,
        decisionSummary: `Prepared candidate proposal for "${incident.title}" using ${ctx.vehicles.find((v) => v.id === chosen.vehicleId)?.callsign ?? chosen.vehicleId} (awaiting human approval) [SIMULATED]`,
        rationale: chosen.rationale,
        confidence: 0.91,
        inputsJson: {
          category: incident.category,
          priorityScore: incident.priorityScore,
          feasibleUnitsConsidered: candidates.length,
        },
        outputsJson: {
          vehicleId: chosen.vehicleId,
          etaMin: chosen.routeEval.safestRoute.totalTimeMin,
          supplyAllocation: chosen.supplyAllocation,
        },
      });
    } else {
      ctx.decisions.push({
        agentName: 'DispatchAgent',
        stageOrder: 4,
        targetType: 'incident',
        targetId: incident.id,
        decisionSummary: `No eligible unit available to propose for "${incident.title}" [SIMULATED]`,
        rationale: 'Available units either lacked capability/fuel, were rejected previously, or had no safe route.',
        confidence: 0.84,
        inputsJson: { category: incident.category, priorityScore: incident.priorityScore },
        outputsJson: { proposed: false },
      });
    }
  }
}
