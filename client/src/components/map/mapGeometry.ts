import type {
  DispatchProposalRecord,
  DispatchRecord,
  IncidentRecord,
  RoadSegmentRecord,
  RoutePath,
  ScenarioType,
  SectorRecord,
  ShelterRecord,
  SupplyDepotRecord,
  VehicleRecord,
  WeatherSnapshotRecord,
} from '@reliefmesh/shared';

export type MapSelection =
  | { kind: 'sector'; item: SectorRecord; weather: WeatherSnapshotRecord | null }
  | { kind: 'road'; item: RoadSegmentRecord }
  | { kind: 'incident'; item: IncidentRecord }
  | { kind: 'vehicle'; item: VehicleRecord }
  | { kind: 'shelter'; item: ShelterRecord }
  | { kind: 'depot'; item: SupplyDepotRecord }
  | {
      kind: 'route';
      item: {
        id: string;
        label: string;
        variant: 'approved' | 'proposed' | 'risky_alt';
        route: RoutePath;
        etaMin: number;
        safetyExplanation: string;
        incidentTitle: string;
        vehicleCallsign: string;
      };
    }
  | null;

export interface MapLayerState {
  sectors: boolean;
  waterFloods: boolean;
  roads: boolean;
  routes: boolean;
  vehicles: boolean;
  incidents: boolean;
  shelters: boolean;
  depots: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export function sectorCenter(sec: SectorRecord): Point2D {
  return {
    x: 200 + sec.gridX * 340,
    y: 100 + sec.gridY * 165,
  };
}

export function getScenarioWaterPath(scenarioType: ScenarioType): string {
  if (scenarioType === 'coastal_cyclone') {
    // Northern coastal harbor shoreline curving along Harbor Ward & Old Port
    return 'M -40 -40 L 780 -40 L 780 48 C 635 68, 520 34, 385 52 C 250 70, 130 32, -40 56 Z';
  }
  if (scenarioType === 'flash_flood_valley') {
    // Winding gorge/river channel cutting diagonally across upper & mid valley
    return 'M -40 72 C 110 56, 220 116, 365 92 C 500 70, 620 148, 780 124 L 780 156 C 615 180, 495 102, 360 124 C 215 148, 105 88, -40 104 Z';
  }
  // Urban canal channel
  return 'M -40 202 C 140 192, 260 220, 420 205 C 560 192, 660 218, 780 204 L 780 222 C 660 236, 560 210, 420 223 C 260 238, 140 210, -40 220 Z';
}

export function computeRoutePoints(
  sectorIds: string[],
  sectorMap: Map<string, SectorRecord>
): string {
  return sectorIds
    .map((id) => sectorMap.get(id))
    .filter((s): s is SectorRecord => Boolean(s))
    .map((s) => {
      const c = sectorCenter(s);
      return `${c.x},${c.y}`;
    })
    .join(' ');
}

export interface PositionedItem<T> {
  item: T;
  x: number;
  y: number;
  wasOffset: boolean;
  anchorX: number;
  anchorY: number;
}

/**
 * Deterministically fans out markers that sit within minDistance px of an already-placed
 * marker so incidents, vehicles, shelters, and depots never overlap illegibly.
 */
export function resolveMarkerCollisions<T>(
  entries: Array<{ id: string; item: T; x: number; y: number }>,
  occupiedAnchors: Point2D[] = [],
  minDistance = 28
): PositionedItem<T>[] {
  const placed: Point2D[] = [...occupiedAnchors];
  const results: PositionedItem<T>[] = [];

  for (const entry of entries) {
    let px = entry.x;
    let py = entry.y;
    let offset = false;

    const collides = (cx: number, cy: number) =>
      placed.some((p) => Math.hypot(p.x - cx, p.y - cy) < minDistance);

    if (collides(px, py)) {
      offset = true;
      const ringAngles = [0, 45, 90, 135, 180, 225, 270, 315];
      for (const radius of [28, 44, 60]) {
        let found = false;
        for (const deg of ringAngles) {
          const rad = (deg * Math.PI) / 180;
          const tx = Math.round((entry.x + Math.cos(rad) * radius) * 10) / 10;
          const ty = Math.round((entry.y + Math.sin(rad) * radius) * 10) / 10;
          if (!collides(tx, ty)) {
            px = tx;
            py = ty;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }

    placed.push({ x: px, y: py });
    results.push({
      item: entry.item,
      x: px,
      y: py,
      wasOffset: offset,
      anchorX: entry.x,
      anchorY: entry.y,
    });
  }

  return results;
}

export function buildSelectableRoutes(params: {
  dispatches: DispatchRecord[];
  proposals: DispatchProposalRecord[];
  incidents: IncidentRecord[];
  vehicles: VehicleRecord[];
}) {
  const incMap = new Map(params.incidents.map((i) => [i.id, i]));
  const vehMap = new Map(params.vehicles.map((v) => [v.id, v]));

  const routes: Array<{
    id: string;
    label: string;
    variant: 'approved' | 'proposed' | 'risky_alt';
    route: RoutePath;
    etaMin: number;
    safetyExplanation: string;
    incidentTitle: string;
    vehicleCallsign: string;
  }> = [];

  for (const d of params.dispatches) {
    if (d.status !== 'en_route' && d.status !== 'arrived') continue;
    if (d.route.sectorIds.length < 2) continue;
    const incTitle = incMap.get(d.incidentId)?.title ?? d.incidentId;
    const callsign = vehMap.get(d.vehicleId)?.callsign ?? d.vehicleId;
    const matchingProp = d.proposalId
      ? params.proposals.find((p) => p.id === d.proposalId)
      : undefined;

    routes.push({
      id: `route-dsp-${d.id}`,
      label: `Active Dispatch · ${callsign}`,
      variant: 'approved',
      route: d.route,
      etaMin: d.etaMin,
      safetyExplanation:
        matchingProp?.safetyExplanation ??
        `Approved ${d.route.mode} dispatch route (${d.etaMin} min ETA, risk ${d.routeRiskScore}) [SIMULATED].`,
      incidentTitle: incTitle,
      vehicleCallsign: callsign,
    });
  }

  for (const p of params.proposals) {
    if (p.status !== 'pending_approval') continue;
    const incTitle = incMap.get(p.incidentId)?.title ?? p.incidentId;
    const callsign = vehMap.get(p.vehicleId)?.callsign ?? p.vehicleId;

    if (p.alternativeRoute && p.alternativeRoute.sectorIds.length >= 2) {
      routes.push({
        id: `route-alt-${p.id}`,
        label: `Risky Faster Alt · ${callsign}`,
        variant: 'risky_alt',
        route: p.alternativeRoute,
        etaMin: p.alternativeRoute.totalTimeMin,
        safetyExplanation: `Higher-risk alternative avoided in favor of safer corridor. ${p.safetyExplanation}`,
        incidentTitle: incTitle,
        vehicleCallsign: callsign,
      });
    }

    if (p.selectedRoute.sectorIds.length >= 2) {
      routes.push({
        id: `route-prop-${p.id}`,
        label: `Proposed Safe Route · ${callsign}`,
        variant: 'proposed',
        route: p.selectedRoute,
        etaMin: p.etaMin,
        safetyExplanation: p.safetyExplanation,
        incidentTitle: incTitle,
        vehicleCallsign: callsign,
      });
    }
  }

  return routes;
}
