import type {
  ActionPlanRecord,
  DispatchProposalRecord,
  IncidentCategory,
  SupplyAllocation,
  VehicleType,
} from '@reliefmesh/shared';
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

export interface CoordinationOutput {
  approvedProposalsToStage: DispatchProposalRecord[];
  actionPlan: ActionPlanRecord;
}

/**
 * Stage 6 — Coordination & Conflict Resolution Agent
 * Expires stale pending proposals, resolves competing vehicle/supply/shelter claims,
 * validates route safety, and outputs a single consistent Action Plan + staged proposals.
 */
export function runCoordinationAgent(ctx: MeshContext): CoordinationOutput {
  const blockedRoadIds = new Set(
    ctx.roads.filter((r) => r.condition === 'blocked').map((r) => r.id)
  );
  const vehicleMap = new Map(ctx.vehicles.map((v) => [v.id, v]));
  const incidentMap = new Map(ctx.incidents.map((i) => [i.id, i]));
  const shelterMap = new Map(ctx.shelters.map((s) => [s.id, s]));

  // Track resources already held by valid existing pending proposals
  const claimedVehicleIds = new Set<string>();
  const claimedVehicleWinner = new Map<string, string>();

  const depotStock = new Map(
    ctx.depots.map((d) => [
      d.id,
      {
        name: d.name,
        foodUnits: d.foodUnits,
        waterUnits: d.waterUnits,
        medicalKits: d.medicalKits,
        generatorUnits: d.generatorUnits,
      },
    ])
  );

  // 1. Audit existing pending_approval proposals for staleness
  for (const existing of ctx.existingProposals) {
    if (existing.status !== 'pending_approval') continue;

    const vehicle = vehicleMap.get(existing.vehicleId);
    const incident = incidentMap.get(existing.incidentId);
    const shelter = existing.shelterId ? shelterMap.get(existing.shelterId) : null;
    const usesBlockedRoad = existing.selectedRoute.steps.some(
      (st) => st.roadSegmentId !== null && blockedRoadIds.has(st.roadSegmentId)
    );

    const staleReason =
      !vehicle || vehicle.status !== 'available'
        ? 'Assigned vehicle is no longer available'
        : !incident || incident.status === 'resolved' || ctx.activeDispatchIncidentIds.has(incident.id)
          ? 'Incident already resolved or dispatched'
          : usesBlockedRoad
            ? 'Proposed route now crosses a blocked road segment'
            : shelter && (shelter.status === 'full' || shelter.status === 'offline')
              ? 'Target shelter became full or offline'
              : null;

    if (staleReason) {
      ctx.expiredProposalIds.push(existing.id);
      ctx.conflictsResolved.push({
        conflictType: usesBlockedRoad ? 'blocked_route_invalidated' : 'stale_proposal_expired',
        resourceId: existing.id,
        winningIncidentId: null,
        affectedIncidentIds: [existing.incidentId],
        resolution: `Expired stale proposal ${existing.id}: ${staleReason} [SIMULATED].`,
      });
    } else {
      claimedVehicleIds.add(existing.vehicleId);
      claimedVehicleWinner.set(existing.vehicleId, existing.incidentId);

      if (existing.supplyAllocation) {
        const stock = depotStock.get(existing.supplyAllocation.depotId);
        if (stock) {
          stock.foodUnits = Math.max(0, stock.foodUnits - existing.supplyAllocation.foodUnits);
          stock.waterUnits = Math.max(0, stock.waterUnits - existing.supplyAllocation.waterUnits);
          stock.medicalKits = Math.max(0, stock.medicalKits - existing.supplyAllocation.medicalKits);
          stock.generatorUnits = Math.max(0, stock.generatorUnits - existing.supplyAllocation.generatorUnits);
        }
      }
    }
  }

  // 2. Process new candidate proposals ordered by Priority & Fairness score
  const sortedCandidates = [...ctx.candidateProposals].sort(
    (a, b) => b.priorityScore - a.priorityScore || b.matchScore - a.matchScore
  );

  const stagedProposals: DispatchProposalRecord[] = [];
  const stagedIncidentIds = new Set<string>();

  for (let idx = 0; idx < sortedCandidates.length; idx++) {
    const candidate = sortedCandidates[idx]!;
    if (stagedIncidentIds.has(candidate.incidentId)) continue;

    const incident = incidentMap.get(candidate.incidentId);
    if (!incident || incident.status === 'resolved' || ctx.activeDispatchIncidentIds.has(incident.id)) {
      continue;
    }

    let chosenCandidate: CandidateProposal | null = candidate;

    // Resolve vehicle contention if preferred vehicle is already claimed
    if (claimedVehicleIds.has(chosenCandidate.vehicleId)) {
      const winnerId = claimedVehicleWinner.get(chosenCandidate.vehicleId) ?? null;
      const contendedVehicle = vehicleMap.get(chosenCandidate.vehicleId);

      const fallbackPrefs = CATEGORY_UNIT_PREFERENCE[incident.category];
      let replacement: CandidateProposal | null = null;

      for (const altVehicle of ctx.vehicles) {
        if (altVehicle.status !== 'available') continue;
        if (altVehicle.fuelPct < 20) continue;
        if (claimedVehicleIds.has(altVehicle.id)) continue;
        if (ctx.rejectedPairings.has(`${incident.id}:${altVehicle.id}`)) continue;
        if (!fallbackPrefs.includes(altVehicle.unitType)) continue;

        const routeEval = evaluateRouteWithAlternative({
          fromSectorId: altVehicle.currentSectorId,
          toSectorId: incident.sectorId,
          unitType: altVehicle.unitType,
          sectors: ctx.sectors,
          roads: ctx.roads,
          weather: ctx.weather,
        });

        if (!routeEval.safestRoute.isFeasible) continue;

        replacement = {
          ...chosenCandidate,
          vehicleId: altVehicle.id,
          routeEval,
          rationale: `Reassigned to ${altVehicle.callsign} (${altVehicle.unitType}, ETA ${routeEval.safestRoute.totalTimeMin} min) after ${contendedVehicle?.callsign ?? chosenCandidate.vehicleId} was awarded to higher-priority incident.`,
        };
        break;
      }

      ctx.conflictsResolved.push({
        conflictType: 'vehicle_contention',
        resourceId: chosenCandidate.vehicleId,
        winningIncidentId: winnerId,
        affectedIncidentIds: winnerId ? [winnerId, incident.id] : [incident.id],
        resolution: replacement
          ? `Resolved contention for ${contendedVehicle?.callsign ?? chosenCandidate.vehicleId} in favor of ${winnerId ?? 'existing proposal'}; rerouted ${incident.id} to ${vehicleMap.get(replacement.vehicleId)?.callsign ?? replacement.vehicleId} [SIMULATED].`
          : `Resolved contention for ${contendedVehicle?.callsign ?? chosenCandidate.vehicleId} in favor of ${winnerId ?? 'existing proposal'}; no secondary unit available for ${incident.id} [SIMULATED].`,
      });

      chosenCandidate = replacement;
    }

    if (!chosenCandidate) continue;

    // Validate selected route has zero blocked segments
    const routeUsesBlocked = chosenCandidate.routeEval.safestRoute.steps.some(
      (st) => st.roadSegmentId !== null && blockedRoadIds.has(st.roadSegmentId)
    );
    if (!chosenCandidate.routeEval.safestRoute.isFeasible || routeUsesBlocked) {
      ctx.conflictsResolved.push({
        conflictType: 'blocked_route_invalidated',
        resourceId: chosenCandidate.vehicleId,
        winningIncidentId: null,
        affectedIncidentIds: [incident.id],
        resolution: `Dropped unsafe proposal for ${incident.id}: route crosses blocked road [SIMULATED].`,
      });
      continue;
    }

    // Validate & reserve supply allocation if present
    let finalSupply: SupplyAllocation | null = chosenCandidate.supplyAllocation;
    if (finalSupply) {
      const stock = depotStock.get(finalSupply.depotId);
      const hasEnough =
        stock &&
        stock.foodUnits >= finalSupply.foodUnits &&
        stock.waterUnits >= finalSupply.waterUnits &&
        stock.medicalKits >= finalSupply.medicalKits &&
        stock.generatorUnits >= finalSupply.generatorUnits;

      if (!hasEnough) {
        // Attempt fallback depot
        let altSupply: SupplyAllocation | null = null;
        for (const [depotId, altStock] of depotStock.entries()) {
          if (
            altStock.foodUnits >= finalSupply.foodUnits &&
            altStock.waterUnits >= finalSupply.waterUnits &&
            altStock.medicalKits >= finalSupply.medicalKits &&
            altStock.generatorUnits >= finalSupply.generatorUnits
          ) {
            altSupply = {
              depotId,
              depotName: altStock.name,
              foodUnits: finalSupply.foodUnits,
              waterUnits: finalSupply.waterUnits,
              medicalKits: finalSupply.medicalKits,
              generatorUnits: finalSupply.generatorUnits,
            };
            break;
          }
        }

        ctx.conflictsResolved.push({
          conflictType: 'supply_shortage',
          resourceId: finalSupply.depotId,
          winningIncidentId: null,
          affectedIncidentIds: [incident.id],
          resolution: altSupply
            ? `Depot ${finalSupply.depotName} depleted by higher-priority claim; switched supply allocation for ${incident.id} to ${altSupply.depotName} [SIMULATED].`
            : `Insufficient depot stock for ${incident.id}; omitted supply bundle while keeping rescue response [SIMULATED].`,
        });

        if (!altSupply && incident.category === 'supply') {
          continue;
        }
        finalSupply = altSupply;
      }

      if (finalSupply) {
        const chosenStock = depotStock.get(finalSupply.depotId)!;
        chosenStock.foodUnits -= finalSupply.foodUnits;
        chosenStock.waterUnits -= finalSupply.waterUnits;
        chosenStock.medicalKits -= finalSupply.medicalKits;
        chosenStock.generatorUnits -= finalSupply.generatorUnits;
      }
    }

    // Validate shelter headroom
    let finalShelterId = chosenCandidate.shelterId;
    if (finalShelterId) {
      const sh = shelterMap.get(finalShelterId);
      if (!sh || sh.status === 'full' || sh.status === 'offline') {
        const altShelter = ctx.shelters.find(
          (s) => s.status !== 'full' && s.status !== 'offline' && s.occupancyCurrent < s.capacityTotal
        );
        ctx.conflictsResolved.push({
          conflictType: 'shelter_overflow',
          resourceId: finalShelterId,
          winningIncidentId: null,
          affectedIncidentIds: [incident.id],
          resolution: altShelter
            ? `Redirected shelter destination from ${sh?.name ?? finalShelterId} to ${altShelter.name} [SIMULATED].`
            : `Cleared full/offline shelter ${finalShelterId} from proposal [SIMULATED].`,
        });
        finalShelterId = altShelter?.id ?? null;
      }
    }

    // Reserve resource within this coordinated cycle and stage proposal as pending_approval
    claimedVehicleIds.add(chosenCandidate.vehicleId);
    claimedVehicleWinner.set(chosenCandidate.vehicleId, incident.id);
    stagedIncidentIds.add(incident.id);
    incident.status = 'proposed';

    const proposalId = `prop-${ctx.cycleId}-${stagedProposals.length + 1}`;
    stagedProposals.push({
      id: proposalId,
      simulationId: ctx.simulationId,
      cycleId: ctx.cycleId,
      incidentId: incident.id,
      vehicleId: chosenCandidate.vehicleId,
      shelterId: finalShelterId,
      supplyAllocation: finalSupply,
      selectedRoute: chosenCandidate.routeEval.safestRoute,
      alternativeRoute: chosenCandidate.routeEval.fastestAlternative,
      etaMin: chosenCandidate.routeEval.safestRoute.totalTimeMin,
      routeRiskScore: chosenCandidate.routeEval.safestRoute.totalRiskScore,
      safetyExplanation: chosenCandidate.routeEval.safetyExplanation,
      priorityScore: chosenCandidate.priorityScore,
      status: 'pending_approval',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: ctx.nowIso,
    });
  }

  const planId = `plan-${ctx.cycleId}`;
  const summary =
    `Coordinated Cycle ${ctx.cycleId} [SIMULATED]: Evaluated ${ctx.incidents.filter((i) => i.status !== 'resolved').length} active incident(s), ` +
    `staged ${stagedProposals.length} dispatch proposal(s) awaiting human approval, ` +
    `expired ${ctx.expiredProposalIds.length} stale proposal(s), ` +
    `and resolved ${ctx.conflictsResolved.length} resource/route conflict(s).`;

  const actionPlan: ActionPlanRecord = {
    id: planId,
    simulationId: ctx.simulationId,
    cycleId: ctx.cycleId,
    summary,
    conflictsDetectedCount: ctx.conflictsResolved.length,
    conflictsResolved: ctx.conflictsResolved,
    proposalsCreatedCount: stagedProposals.length,
    isSimulated: true,
    createdAt: ctx.nowIso,
  };

  ctx.decisions.push({
    agentName: 'CoordinationAgent',
    stageOrder: 6,
    targetType: 'action_plan',
    targetId: planId,
    decisionSummary: summary,
    rationale:
      ctx.conflictsResolved.length > 0
        ? ctx.conflictsResolved.map((c) => c.resolution).join(' | ')
        : 'All agent proposals validated with zero resource contentions or route conflicts.',
    confidence: 0.97,
    inputsJson: {
      candidateCount: ctx.candidateProposals.length,
      existingPendingCount: ctx.existingProposals.filter((p) => p.status === 'pending_approval').length,
    },
    outputsJson: {
      proposalsCreated: stagedProposals.map((p) => p.id),
      expiredProposalIds: ctx.expiredProposalIds,
      conflictsResolvedCount: ctx.conflictsResolved.length,
    },
  });

  ctx.events.push({
    level: ctx.conflictsResolved.length > 0 ? 'warn' : 'info',
    category: 'orchestration',
    message: summary,
    metadataJson: {
      cycleId: ctx.cycleId,
      proposalsCreatedCount: stagedProposals.length,
      conflictsResolvedCount: ctx.conflictsResolved.length,
    },
  });

  return {
    approvedProposalsToStage: stagedProposals,
    actionPlan,
  };
}
