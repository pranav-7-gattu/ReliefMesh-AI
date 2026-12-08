import type { ShelterStatus } from '@reliefmesh/shared';
import type { MeshContext } from './types.js';

function deriveShelterStatus(
  currentStatus: ShelterStatus,
  occupancyCurrent: number,
  capacityTotal: number
): ShelterStatus {
  if (currentStatus === 'offline') return 'offline';
  const ratio = occupancyCurrent / capacityTotal;
  if (ratio >= 1.0) return 'full';
  if (ratio >= 0.85) return 'near_capacity';
  return 'open';
}

/**
 * Stage 5 — Shelter & Evacuation Agent
 * Monitors shelter capacity, medical beds, power/water reserves, and depot inventory.
 * Flags overcrowded shelters and assigns optimal receiving shelters to candidate proposals.
 */
export function runShelterAgent(ctx: MeshContext): void {
  const openAlternatives = ctx.shelters
    .map((s) => ({
      shelter: s,
      occupancyPct: Math.round((s.occupancyCurrent / s.capacityTotal) * 1000) / 10,
      freeCapacity: Math.max(0, s.capacityTotal - s.occupancyCurrent),
      freeMedicalBeds: Math.max(0, s.medicalBedsTotal - s.medicalBedsUsed),
    }))
    .sort((a, b) => a.occupancyPct - b.occupancyPct);

  for (const s of ctx.shelters) {
    const nextStatus = deriveShelterStatus(s.status, s.occupancyCurrent, s.capacityTotal);
    s.status = nextStatus;

    const occupancyPct = Math.round((s.occupancyCurrent / s.capacityTotal) * 1000) / 10;
    const freeBeds = Math.max(0, s.medicalBedsTotal - s.medicalBedsUsed);

    const isStressed =
      nextStatus === 'full' ||
      nextStatus === 'near_capacity' ||
      s.waterPct < 45 ||
      s.powerPct < 45;

    const bestAlt = openAlternatives.find(
      (alt) => alt.shelter.id !== s.id && alt.shelter.status !== 'full' && alt.shelter.status !== 'offline' && alt.occupancyPct < 85
    );

    const reallocationNeeded =
      s.waterPct < 55 || s.powerPct < 55
        ? {
            waterUnits: s.waterPct < 55 ? 250 : 0,
            foodUnits: occupancyPct >= 80 ? 120 : 0,
            medicalKits: freeBeds < 5 ? 20 : 0,
            generatorUnits: s.powerPct < 55 ? 1 : 0,
          }
        : null;

    ctx.shelterRecommendations.push({
      shelterId: s.id,
      shelterName: s.name,
      status: nextStatus,
      occupancyPct,
      availableBeds: freeBeds,
      recommendedAlternativeShelterId: isStressed && bestAlt ? bestAlt.shelter.id : null,
      recommendedAlternativeShelterName: isStressed && bestAlt ? bestAlt.shelter.name : null,
      reallocationNeeded,
    });

    if (isStressed) {
      ctx.decisions.push({
        agentName: 'ShelterAgent',
        stageOrder: 5,
        targetType: 'shelter',
        targetId: s.id,
        decisionSummary: `Shelter "${s.name}" flagged ${nextStatus.toUpperCase()} (${occupancyPct}% occupancy, water ${s.waterPct}%, power ${s.powerPct}%) [SIMULATED]`,
        rationale: bestAlt
          ? `Recommend diverting new evacuees to "${bestAlt.shelter.name}" (${bestAlt.occupancyPct}% occupancy, ${bestAlt.freeMedicalBeds} medical beds free).`
          : 'No low-occupancy alternative shelter available; prioritize utility/supply dispatch.',
        confidence: 0.94,
        inputsJson: {
          occupancyCurrent: s.occupancyCurrent,
          capacityTotal: s.capacityTotal,
          waterPct: s.waterPct,
          powerPct: s.powerPct,
        },
        outputsJson: {
          status: nextStatus,
          alternativeShelterId: bestAlt?.shelter.id ?? null,
          reallocationNeeded,
        },
      });
    }
  }

  // Assign optimal destination shelter to evacuation/medical candidate proposals
  const incidentMap = new Map(ctx.incidents.map((i) => [i.id, i]));

  for (const proposal of ctx.candidateProposals) {
    const incident = incidentMap.get(proposal.incidentId);
    if (!incident) continue;
    if (!['rescue', 'medical', 'flood', 'fire'].includes(incident.category)) continue;

    const needsMedical = incident.category === 'medical' || incident.casualtiesEst > 0;
    const eligible = ctx.shelters
      .filter((s) => s.status !== 'offline' && s.status !== 'full' && s.capacityTotal - s.occupancyCurrent > 0)
      .sort((a, b) => {
        const aLocal = a.sectorId === incident.sectorId ? 0 : 1;
        const bLocal = b.sectorId === incident.sectorId ? 0 : 1;
        const aMedOk = !needsMedical || a.medicalBedsTotal - a.medicalBedsUsed > 0 ? 0 : 1;
        const bMedOk = !needsMedical || b.medicalBedsTotal - b.medicalBedsUsed > 0 ? 0 : 1;
        if (aMedOk !== bMedOk) return aMedOk - bMedOk;
        const aOcc = a.occupancyCurrent / a.capacityTotal;
        const bOcc = b.occupancyCurrent / b.capacityTotal;
        return aLocal - bLocal || aOcc - bOcc;
      });

    const target = eligible[0];
    if (target) {
      proposal.shelterId = target.id;
      proposal.rationale += ` Assigned receiving shelter: ${target.name} (${target.occupancyCurrent}/${target.capacityTotal} occupied).`;
    }
  }
}
