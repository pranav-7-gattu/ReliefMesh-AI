import type { IncidentCategory, IncidentSeverity, PriorityBreakdown, VehicleType } from '@reliefmesh/shared';
import type { MeshContext } from './types.js';

const WEIGHTS = {
  severity: 0.32,
  population: 0.20,
  vulnerable: 0.22,
  waitTime: 0.16,
  resourceFit: 0.10,
} as const;

const SEVERITY_BASE: Record<IncidentSeverity, number> = {
  P1: 100,
  P2: 75,
  P3: 48,
  P4: 22,
};

const CATEGORY_PREFERRED_UNITS: Record<IncidentCategory, VehicleType[]> = {
  medical: ['ambulance', 'drone', 'rescue_truck'],
  rescue: ['rescue_truck', 'boat', 'ambulance'],
  fire: ['fire_engine', 'rescue_truck'],
  flood: ['boat', 'rescue_truck', 'drone'],
  utility: ['rescue_truck', 'supply_van', 'drone'],
  supply: ['supply_van', 'drone', 'rescue_truck'],
};

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Computes transparent weighted priority & fairness breakdown for an incident.
 * Includes an anti-starvation ramp and remote/smaller-community fairness boost
 * so lower-population or degraded-comms sectors are not repeatedly neglected.
 */
export function calculateIncidentPriority(
  params: {
    severity: IncidentSeverity;
    category: IncidentCategory;
    peopleAffected: number;
    vulnerableAffected: number;
    casualtiesEst: number;
    createdAt: string;
    sectorPopulationEst: number;
    sectorCommsDegraded: boolean;
    availableVehicleTypes: VehicleType[];
  },
  nowMs: number
): PriorityBreakdown {
  const severityScore = SEVERITY_BASE[params.severity];

  // Population impact (affected count + casualty urgency)
  const popRaw = (params.peopleAffected / 140) * 80 + Math.min(20, params.casualtiesEst * 5);
  const populationScore = round2(clamp(popRaw));

  // Vulnerable population impact (elderly, ICU, mobility-impaired, children)
  const vulnerableRatio =
    params.peopleAffected > 0 ? params.vulnerableAffected / params.peopleAffected : 0;
  const vulnRaw = (params.vulnerableAffected / 40) * 75 + vulnerableRatio * 25;
  const vulnerableScore = round2(clamp(vulnRaw));

  // Waiting time & anti-starvation fairness boost
  const createdMs = Date.parse(params.createdAt);
  const waitMinutes = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 60000) : 0;

  // Non-linear wait escalation: reaches 60 by 30 min, 100 by ~60 min
  const baseWaitScore = clamp((waitMinutes / 45) * 85);
  const isSmallerOrRemoteCommunity =
    params.sectorPopulationEst <= 15000 || params.sectorCommsDegraded;
  const fairnessBoost = isSmallerOrRemoteCommunity && waitMinutes >= 10 ? 15 : isSmallerOrRemoteCommunity ? 6 : 0;
  const waitTimeScore = round2(clamp(baseWaitScore + fairnessBoost));
  const fairnessBoostApplied = fairnessBoost > 0;

  // Resource fit: 100 if primary preferred unit is available, 70 if secondary, 35 if constrained
  const preferred = CATEGORY_PREFERRED_UNITS[params.category];
  const hasPrimary = preferred[0] ? params.availableVehicleTypes.includes(preferred[0]) : false;
  const hasSecondary = preferred.slice(1).some((u) => params.availableVehicleTypes.includes(u));
  const resourceFitScore = hasPrimary ? 100 : hasSecondary ? 70 : 35;

  const totalScore = round2(
    clamp(
      severityScore * WEIGHTS.severity +
        populationScore * WEIGHTS.population +
        vulnerableScore * WEIGHTS.vulnerable +
        waitTimeScore * WEIGHTS.waitTime +
        resourceFitScore * WEIGHTS.resourceFit
    )
  );

  return {
    severityScore,
    populationScore,
    vulnerableScore,
    waitTimeScore,
    resourceFitScore,
    fairnessBoostApplied,
    weights: { ...WEIGHTS },
    totalScore,
  };
}

/**
 * Stage 1 — Priority & Fairness Agent
 * Scores and ranks all unresolved incidents transparently.
 */
export function runPriorityAgent(ctx: MeshContext): void {
  const sectorMap = new Map(ctx.sectors.map((s) => [s.id, s]));
  const availableVehicleTypes = ctx.vehicles
    .filter((v) => v.status === 'available')
    .map((v) => v.unitType);

  for (const incident of ctx.incidents) {
    if (incident.status === 'resolved') {
      continue;
    }

    const sector = sectorMap.get(incident.sectorId);
    const breakdown = calculateIncidentPriority(
      {
        severity: incident.severity,
        category: incident.category,
        peopleAffected: incident.peopleAffected,
        vulnerableAffected: incident.vulnerableAffected,
        casualtiesEst: incident.casualtiesEst,
        createdAt: incident.createdAt,
        sectorPopulationEst: sector?.populationEst ?? 20000,
        sectorCommsDegraded: sector ? sector.commsStatus !== 'online' : false,
        availableVehicleTypes,
      },
      ctx.nowMs
    );

    incident.priorityScore = breakdown.totalScore;
    incident.priorityBreakdown = breakdown;
    if (incident.status === 'open') {
      incident.status = 'triaged';
    }

    ctx.decisions.push({
      agentName: 'PriorityAgent',
      stageOrder: 1,
      targetType: 'incident',
      targetId: incident.id,
      decisionSummary: `Scored ${incident.severity} incident "${incident.title}" at ${breakdown.totalScore}/100 [SIMULATED]`,
      rationale: `Severity=${breakdown.severityScore}, Pop=${breakdown.populationScore}, Vulnerable=${breakdown.vulnerableScore}, Wait/Fairness=${breakdown.waitTimeScore}${breakdown.fairnessBoostApplied ? ' (community fairness boost)' : ''}, ResourceFit=${breakdown.resourceFitScore}.`,
      confidence: 0.96,
      inputsJson: {
        severity: incident.severity,
        peopleAffected: incident.peopleAffected,
        vulnerableAffected: incident.vulnerableAffected,
        sectorCode: sector?.code ?? incident.sectorId,
      },
      outputsJson: { ...breakdown },
    });
  }

  // Rank unresolved incidents highest-first, deterministic tie-breakers
  ctx.incidents.sort((a, b) => {
    if (a.status === 'resolved' && b.status !== 'resolved') return 1;
    if (b.status === 'resolved' && a.status !== 'resolved') return -1;
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  });
}
