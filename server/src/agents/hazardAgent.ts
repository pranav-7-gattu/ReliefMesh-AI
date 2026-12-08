import type { HazardLevel } from '@reliefmesh/shared';
import type { MeshContext } from './types.js';

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, Math.round(val * 1000) / 1000));
}

function classifyHazardLevel(index: number): HazardLevel {
  if (index >= 0.78) return 'severe';
  if (index >= 0.55) return 'high';
  if (index >= 0.30) return 'moderate';
  return 'low';
}

/**
 * Stage 2 — Weather & Hazard Agent
 * Evaluates simulated weather telemetry, updates sector hazard levels,
 * and propagates flood/environmental risk to connected road segments.
 */
export function runHazardAgent(ctx: MeshContext): void {
  const weatherBySector = new Map(ctx.weather.map((w) => [w.sectorId, w]));
  const sectorRiskIndex = new Map<string, { hazardIndex: number; floodFactor: number }>();

  for (const sector of ctx.sectors) {
    const wx = weatherBySector.get(sector.id);
    if (!wx) {
      sectorRiskIndex.set(sector.id, { hazardIndex: 0.2, floodFactor: 0.05 });
      continue;
    }

    const windNorm = Math.min(1, wx.windKph / 120);
    const floodNorm = Math.min(1, wx.floodDepthM / 1.5);
    const rainNorm = Math.min(1, wx.rainfallMmHr / 80);
    const visPenalty = Math.max(0, 1 - wx.visibilityKm / 10);

    const computedIndex = clamp01(
      0.35 * windNorm + 0.30 * floodNorm + 0.20 * rainNorm + 0.15 * visPenalty
    );
    const effectiveIndex = Math.max(wx.severityIndex, computedIndex);
    wx.severityIndex = clamp01(effectiveIndex);

    const prevHazard = sector.hazardLevel;
    const nextHazard = classifyHazardLevel(effectiveIndex);
    sector.hazardLevel = nextHazard;

    sectorRiskIndex.set(sector.id, {
      hazardIndex: effectiveIndex,
      floodFactor: floodNorm,
    });

    if (prevHazard !== nextHazard || nextHazard === 'high' || nextHazard === 'severe') {
      ctx.decisions.push({
        agentName: 'HazardAgent',
        stageOrder: 2,
        targetType: 'sector',
        targetId: sector.id,
        decisionSummary: `Sector ${sector.code} (${sector.name}) hazard assessed as ${nextHazard.toUpperCase()} [SIMULATED]`,
        rationale: `Simulated telemetry: ${wx.condition}, wind ${wx.windKph} km/h, rainfall ${wx.rainfallMmHr} mm/h, flood depth ${wx.floodDepthM} m, visibility ${wx.visibilityKm} km (index ${effectiveIndex}).`,
        confidence: 0.93,
        inputsJson: {
          condition: wx.condition,
          windKph: wx.windKph,
          rainfallMmHr: wx.rainfallMmHr,
          floodDepthM: wx.floodDepthM,
          visibilityKm: wx.visibilityKm,
        },
        outputsJson: {
          previousHazard: prevHazard,
          updatedHazard: nextHazard,
          severityIndex: effectiveIndex,
        },
      });
    }
  }

  // Propagate simulated weather risks to road segments without unblocking manually blocked corridors
  for (const road of ctx.roads) {
    const fromRisk = sectorRiskIndex.get(road.fromSectorId) ?? { hazardIndex: 0.2, floodFactor: 0.05 };
    const toRisk = sectorRiskIndex.get(road.toSectorId) ?? { hazardIndex: 0.2, floodFactor: 0.05 };

    const peakHazard = Math.max(fromRisk.hazardIndex, toRisk.hazardIndex);
    const peakFlood = Math.max(fromRisk.floodFactor, toRisk.floodFactor);

    road.envRisk = clamp01(Math.max(road.envRisk, peakHazard * 0.85));
    road.floodSeverity = clamp01(Math.max(road.floodSeverity, peakFlood * 0.9));

    if (road.condition !== 'blocked') {
      if (road.floodSeverity >= 0.65 && road.condition === 'clear') {
        road.condition = 'flooded';
        road.blockageReason = 'Elevated simulated flood surge across corridor';
      } else if (road.envRisk >= 0.50 && road.condition === 'clear') {
        road.condition = 'congested';
      }
    }
  }
}
