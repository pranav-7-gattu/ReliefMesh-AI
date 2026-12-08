import { useRef, useState } from 'react';
import type {
  DashboardSnapshotResponse,
  DispatchProposalRecord,
  IncidentRecord,
  RoadSegmentRecord,
  SectorRecord,
  ShelterRecord,
  SupplyDepotRecord,
  VehicleRecord,
} from '@reliefmesh/shared';
import { VehicleSymbolSvg } from './Icons';
import {
  GenericStatusBadge,
  HazardBadge,
  RoadConditionBadge,
  SeverityBadge,
  ShelterStatusBadge,
  SimulatedBadge,
} from './StatusBadges';

export type MapSelection =
  | { kind: 'sector'; item: SectorRecord }
  | { kind: 'road'; item: RoadSegmentRecord }
  | { kind: 'incident'; item: IncidentRecord }
  | { kind: 'vehicle'; item: VehicleRecord }
  | { kind: 'shelter'; item: ShelterRecord }
  | { kind: 'depot'; item: SupplyDepotRecord }
  | null;

export interface MapLayerState {
  sectors: boolean;
  weather: boolean;
  roads: boolean;
  routes: boolean;
  vehicles: boolean;
  incidents: boolean;
  shelters: boolean;
  depots: boolean;
}

function sectorCenter(sec: SectorRecord): { x: number; y: number } {
  return {
    x: 200 + sec.gridX * 340,
    y: 100 + sec.gridY * 165,
  };
}

function hazardFill(level: SectorRecord['hazardLevel']): string {
  switch (level) {
    case 'severe':
      return 'rgba(248, 113, 113, 0.16)';
    case 'high':
      return 'rgba(251, 146, 60, 0.14)';
    case 'moderate':
      return 'rgba(251, 191, 36, 0.11)';
    default:
      return 'rgba(52, 211, 153, 0.08)';
  }
}

function hazardStroke(level: SectorRecord['hazardLevel']): string {
  switch (level) {
    case 'severe':
      return 'rgba(248, 113, 113, 0.5)';
    case 'high':
      return 'rgba(251, 146, 60, 0.45)';
    case 'moderate':
      return 'rgba(251, 191, 36, 0.35)';
    default:
      return 'rgba(56, 189, 248, 0.28)';
  }
}

interface TacticalMapSvgProps {
  dashboard: DashboardSnapshotResponse;
  initialLayers?: Partial<MapLayerState>;
}

export function TacticalMapSvg({ dashboard, initialLayers }: TacticalMapSvgProps) {
  const [layers, setLayers] = useState<MapLayerState>({
    sectors: true,
    weather: true,
    roads: true,
    routes: true,
    vehicles: true,
    incidents: true,
    shelters: true,
    depots: true,
    ...initialLayers,
  });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [selection, setSelection] = useState<MapSelection>(null);

  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));
  const weatherMap = new Map(dashboard.weather.map((w) => [w.sectorId, w]));

  const toggleLayer = (key: keyof MapLayerState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Determine relevant route/proposal context for selected incident or vehicle
  const relatedProposal: DispatchProposalRecord | null =
    selection?.kind === 'incident'
      ? dashboard.proposals.find(
          (p) =>
            p.incidentId === selection.item.id &&
            (p.status === 'pending_approval' || p.status === 'approved')
        ) ?? null
      : selection?.kind === 'vehicle'
        ? dashboard.proposals.find(
            (p) =>
              p.vehicleId === selection.item.id &&
              (p.status === 'pending_approval' || p.status === 'approved')
          ) ?? null
        : null;

  const activeDispatches = dashboard.dispatches.filter(
    (d) => d.status === 'en_route' || d.status === 'arrived'
  );
  const pendingProposals = dashboard.proposals.filter((p) => p.status === 'pending_approval');

  const viewWidth = 740 / zoom;
  const viewHeight = 520 / zoom;
  const viewX = (740 - viewWidth) / 2 - pan.x;
  const viewY = (520 - viewHeight) / 2 - pan.y;

  return (
    <div className="map-layout">
      <div className="map-frame">
        <div className="map-toolbar">
          <div className="layer-toggles" role="group" aria-label="Map layer controls">
            {(Object.keys(layers) as Array<keyof MapLayerState>).map((key) => (
              <button
                key={key}
                type="button"
                className={`layer-chip ${layers[key] ? 'on' : ''}`}
                onClick={() => toggleLayer(key)}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <SimulatedBadge label="SIMULATED TACTICAL MAP" />
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.7, Math.round((z - 0.15) * 100) / 100))}
            >
              -
            </button>
            <span style={{ fontSize: '0.74rem', minWidth: '42px', textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
            >
              +
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              Reset
            </button>
          </div>
        </div>

        <svg
          viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
          style={{ width: '100%', height: 'auto', minHeight: '420px', display: 'block', cursor: 'grab' }}
          role="img"
          aria-label="Simulated tactical emergency sector map"
          onPointerDown={(e) => {
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = (e.clientX - dragRef.current.startX) / zoom;
            const dy = (e.clientY - dragRef.current.startY) / zoom;
            setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
        >
          <defs>
            <pattern id="tac-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(56,189,248,0.06)" strokeWidth="1" />
            </pattern>
          </defs>

          <rect x="-400" y="-400" width="1600" height="1400" fill="url(#tac-grid)" />

          {/* Sectors */}
          {layers.sectors &&
            dashboard.sectors.map((sec) => {
              const c = sectorCenter(sec);
              const wx = weatherMap.get(sec.id);
              const isSelected = selection?.kind === 'sector' && selection.item.id === sec.id;
              return (
                <g
                  key={sec.id}
                  onClick={() => setSelection({ kind: 'sector', item: sec })}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={c.x - 150}
                    y={c.y - 72}
                    width="300"
                    height="144"
                    rx="10"
                    fill={hazardFill(sec.hazardLevel)}
                    stroke={isSelected ? '#38bdf8' : hazardStroke(sec.hazardLevel)}
                    strokeWidth={isSelected ? 2.4 : 1.3}
                  />
                  <text x={c.x - 138} y={c.y - 52} fill="#f1f6fc" fontSize="11.5" fontWeight="700">
                    {sec.code} · {sec.name}
                  </text>
                  {layers.weather && wx && (
                    <text x={c.x - 138} y={c.y - 36} fill="#9bb0ca" fontSize="9.5">
                      {wx.condition} · {wx.windKph} km/h · Flood {wx.floodDepthM}m [SIM]
                    </text>
                  )}
                </g>
              );
            })}

          {/* Road Segments */}
          {layers.roads &&
            dashboard.roads.map((road) => {
              const from = sectorMap.get(road.fromSectorId);
              const to = sectorMap.get(road.toSectorId);
              if (!from || !to) return null;
              const p1 = sectorCenter(from);
              const p2 = sectorCenter(to);
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              const isSelected = selection?.kind === 'road' && selection.item.id === road.id;

              const color =
                road.condition === 'blocked'
                  ? '#f87171'
                  : road.condition === 'flooded'
                    ? '#fb923c'
                    : road.condition === 'congested'
                      ? '#fbbf24'
                      : '#475569';

              const dash =
                road.condition === 'blocked'
                  ? '6 5'
                  : road.condition === 'flooded'
                    ? '10 4'
                    : road.condition === 'congested'
                      ? '4 4'
                      : undefined;

              return (
                <g
                  key={road.id}
                  onClick={() => setSelection({ kind: 'road', item: road })}
                  style={{ cursor: 'pointer' }}
                >
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={isSelected ? '#38bdf8' : color}
                    strokeWidth={road.condition === 'blocked' || isSelected ? 4 : 3}
                    strokeDasharray={dash}
                    opacity={0.88}
                  />
                  {road.condition === 'blocked' && (
                    <g transform={`translate(${mx}, ${my})`}>
                      <circle r="9" fill="#0b111a" stroke="#f87171" strokeWidth="1.8" />
                      <path d="M-4 -4l8 8M4 -4l-8 8" stroke="#f87171" strokeWidth="2" />
                    </g>
                  )}
                  <text
                    x={mx}
                    y={my - 11}
                    textAnchor="middle"
                    fill="#9bb0ca"
                    fontSize="8.8"
                  >
                    {road.name}
                  </text>
                </g>
              );
            })}

          {/* Route Overlays: Risky Alternatives (orange dashed) + Proposed Safest (cyan) + Active Approved Dispatches (green) */}
          {layers.routes && (
            <g>
              {pendingProposals.map((prop) => {
                const alt = prop.alternativeRoute;
                if (!alt || alt.sectorIds.length < 2) return null;
                const pts = alt.sectorIds
                  .map((id) => sectorMap.get(id))
                  .filter((s): s is SectorRecord => Boolean(s))
                  .map((s) => {
                    const c = sectorCenter(s);
                    return `${c.x},${c.y}`;
                  })
                  .join(' ');
                return (
                  <polyline
                    key={`alt-${prop.id}`}
                    points={pts}
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="2.5"
                    strokeDasharray="3 5"
                    opacity={0.75}
                  />
                );
              })}

              {pendingProposals.map((prop) => {
                if (prop.selectedRoute.sectorIds.length < 2) return null;
                const pts = prop.selectedRoute.sectorIds
                  .map((id) => sectorMap.get(id))
                  .filter((s): s is SectorRecord => Boolean(s))
                  .map((s) => {
                    const c = sectorCenter(s);
                    return `${c.x},${c.y}`;
                  })
                  .join(' ');
                return (
                  <polyline
                    key={`prop-${prop.id}`}
                    points={pts}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="3.2"
                    strokeDasharray="7 4"
                    opacity={0.9}
                  />
                );
              })}

              {activeDispatches.map((dsp) => {
                if (dsp.route.sectorIds.length < 2) return null;
                const pts = dsp.route.sectorIds
                  .map((id) => sectorMap.get(id))
                  .filter((s): s is SectorRecord => Boolean(s))
                  .map((s) => {
                    const c = sectorCenter(s);
                    return `${c.x},${c.y}`;
                  })
                  .join(' ');
                return (
                  <polyline
                    key={`dsp-${dsp.id}`}
                    points={pts}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="4"
                    opacity={0.95}
                  />
                );
              })}
            </g>
          )}

          {/* Supply Depots */}
          {layers.depots &&
            dashboard.depots.map((dep) => {
              const sec = sectorMap.get(dep.sectorId);
              if (!sec) return null;
              const c = sectorCenter(sec);
              const x = c.x + 108;
              const y = c.y + 42;
              return (
                <g
                  key={dep.id}
                  transform={`translate(${x}, ${y})`}
                  onClick={() => setSelection({ kind: 'depot', item: dep })}
                  style={{ cursor: 'pointer' }}
                >
                  <rect x="-9" y="-9" width="18" height="18" rx="3" fill="#0f1724" stroke="#60a5fa" strokeWidth="1.6" />
                  <path d="M-4 -2h8v6h-8zM-4 -2l4-3 4 3" fill="none" stroke="#60a5fa" strokeWidth="1.3" />
                  <text x="0" y="20" textAnchor="middle" fill="#9bb0ca" fontSize="8.5">
                    Depot
                  </text>
                </g>
              );
            })}

          {/* Shelters */}
          {layers.shelters &&
            dashboard.shelters.map((sh) => {
              const color =
                sh.status === 'full' || sh.status === 'offline'
                  ? '#f87171'
                  : sh.status === 'near_capacity'
                    ? '#fbbf24'
                    : '#34d399';
              return (
                <g
                  key={sh.id}
                  transform={`translate(${sh.posX}, ${sh.posY})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Shelter ${sh.name}`}
                  onClick={() => setSelection({ kind: 'shelter', item: sh })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelection({ kind: 'shelter', item: sh });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <polygon points="0,-11 11,-2 8,10 -8,10 -11,-2" fill="#0f1724" stroke={color} strokeWidth="1.8" />
                  <path d="M0 -4v7M-3.5 -0.5h7" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
                  <text x="0" y="21" textAnchor="middle" fill="#cbd5e1" fontSize="8.5">
                    {sh.name.split(' ')[0]} ({Math.round((sh.occupancyCurrent / sh.capacityTotal) * 100)}%)
                  </text>
                </g>
              );
            })}

          {/* Incidents */}
          {layers.incidents &&
            dashboard.incidents.map((inc) => {
              const color =
                inc.status === 'resolved'
                  ? '#34d399'
                  : inc.severity === 'P1'
                    ? '#f87171'
                    : inc.severity === 'P2'
                      ? '#fb923c'
                      : '#fbbf24';
              const isSelected = selection?.kind === 'incident' && selection.item.id === inc.id;
              return (
                <g
                  key={inc.id}
                  transform={`translate(${inc.posX}, ${inc.posY})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Incident ${inc.severity} ${inc.title}`}
                  onClick={() => setSelection({ kind: 'incident', item: inc })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelection({ kind: 'incident', item: inc });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <polygon
                    points="0,-12 12,0 0,12 -12,0"
                    fill="#160c14"
                    stroke={isSelected ? '#ffffff' : color}
                    strokeWidth={isSelected ? 2.6 : 1.8}
                  />
                  <text x="0" y="3.5" textAnchor="middle" fill={color} fontSize="8.5" fontWeight="800">
                    {inc.severity}
                  </text>
                  <text x="0" y="-15" textAnchor="middle" fill="#f1f6fc" fontSize="8.5" fontWeight="600">
                    {inc.title.slice(0, 20)}
                  </text>
                </g>
              );
            })}

          {/* Vehicles */}
          {layers.vehicles &&
            dashboard.vehicles.map((veh) => {
              const color =
                veh.status === 'en_route' || veh.status === 'on_scene'
                  ? '#34d399'
                  : veh.status === 'maintenance'
                    ? '#64748b'
                    : '#38bdf8';
              return (
                <g
                  key={veh.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Vehicle ${veh.callsign} ${veh.unitType}`}
                  onClick={() => setSelection({ kind: 'vehicle', item: veh })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelection({ kind: 'vehicle', item: veh });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <VehicleSymbolSvg unitType={veh.unitType} x={veh.posX} y={veh.posY} color={color} />
                  <text
                    x={veh.posX}
                    y={veh.posY + 20}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="8.6"
                    fontWeight="700"
                  >
                    {veh.callsign}
                  </text>
                </g>
              );
            })}
        </svg>

        {/* Legend */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.85rem',
            padding: '0.55rem 0.85rem',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-panel)',
            fontSize: '0.74rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span><strong style={{ color: 'var(--green)' }}>━━</strong> Approved Dispatch Route</span>
          <span><strong style={{ color: 'var(--cyan)' }}>┄┄</strong> Proposed Safest Route</span>
          <span><strong style={{ color: 'var(--orange)' }}>···</strong> Faster / Riskier Alt</span>
          <span><strong style={{ color: 'var(--red)' }}>✕</strong> Blocked Road (Excluded)</span>
          <span>◆ Incident (P1–P4)</span>
          <span>⬠ Shelter</span>
          <span>▢ Supply Depot</span>
        </div>
      </div>

      {/* Inspection Side Panel */}
      <aside className="card" aria-label="Selected tactical object inspector">
        <div className="card-header">
          <h3 className="card-title">Tactical Inspector</h3>
          <SimulatedBadge label="SIMULATED" />
        </div>

        {!selection && (
          <div className="empty-state">
            Click any sector, road segment, vehicle, incident, shelter, or depot on the SVG map to inspect live simulated telemetry and route safety explanations.
          </div>
        )}

        {selection?.kind === 'incident' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <SeverityBadge severity={selection.item.severity} />
              <GenericStatusBadge value={selection.item.status} />
            </div>
            <strong>{selection.item.title}</strong>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              {selection.item.description}
            </p>
            <div style={{ fontSize: '0.8rem' }}>
              Priority Score: <strong>{selection.item.priorityScore.toFixed(1)}</strong> · Affected:{' '}
              <strong>{selection.item.peopleAffected}</strong> ({selection.item.vulnerableAffected} vulnerable)
            </div>
            {relatedProposal && (
              <div style={{ background: 'var(--bg-panel)', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--cyan)', fontWeight: 700 }}>
                  Proposed Route Safety Explanation
                </div>
                <p style={{ margin: '0.3rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {relatedProposal.safetyExplanation}
                </p>
              </div>
            )}
          </div>
        )}

        {selection?.kind === 'vehicle' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{selection.item.callsign}</strong>
              <GenericStatusBadge value={selection.item.status} />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Type: <strong>{selection.item.unitType.replace('_', ' ')}</strong> · Fuel:{' '}
              <strong>{selection.item.fuelPct}%</strong> · Capacity: <strong>{selection.item.capacity}</strong>
            </div>
            {selection.item.route && (
              <div style={{ background: 'var(--bg-panel)', padding: '0.6rem', borderRadius: '6px' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--green)', fontWeight: 700 }}>
                  Active Route ({selection.item.route.mode})
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  ETA: {selection.item.route.totalTimeMin} min · Risk: {selection.item.route.totalRiskScore}
                </div>
              </div>
            )}
            {relatedProposal && (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {relatedProposal.safetyExplanation}
              </p>
            )}
          </div>
        )}

        {selection?.kind === 'road' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{selection.item.name}</strong>
              <RoadConditionBadge condition={selection.item.condition} />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Base Time: <strong>{selection.item.baseTimeMin} min</strong>
              <br />
              Flood Severity: <strong>{Math.round(selection.item.floodSeverity * 100)}%</strong> · Env Risk:{' '}
              <strong>{Math.round(selection.item.envRisk * 100)}%</strong>
            </div>
            {selection.item.blockageReason && (
              <div style={{ fontSize: '0.78rem', color: 'var(--red)' }}>
                Reason: {selection.item.blockageReason}
              </div>
            )}
          </div>
        )}

        {selection?.kind === 'sector' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>
                {selection.item.code} — {selection.item.name}
              </strong>
              <HazardBadge level={selection.item.hazardLevel} />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Population: <strong>{selection.item.populationEst.toLocaleString()}</strong> (
              {selection.item.vulnerablePopEst.toLocaleString()} vulnerable)
              <br />
              Power: <strong>{selection.item.powerStatus}</strong> · Comms:{' '}
              <strong>{selection.item.commsStatus}</strong>
            </div>
          </div>
        )}

        {selection?.kind === 'shelter' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{selection.item.name}</strong>
              <ShelterStatusBadge status={selection.item.status} />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Occupancy: <strong>{selection.item.occupancyCurrent} / {selection.item.capacityTotal}</strong>
              <br />
              Medical Beds: <strong>{selection.item.medicalBedsUsed} / {selection.item.medicalBedsTotal}</strong>
              <br />
              Water: <strong>{selection.item.waterPct}%</strong> · Power: <strong>{selection.item.powerPct}%</strong>
            </div>
          </div>
        )}

        {selection?.kind === 'depot' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <strong>{selection.item.name}</strong>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Food: <strong>{selection.item.foodUnits}</strong> · Water: <strong>{selection.item.waterUnits}</strong>
              <br />
              Medical Kits: <strong>{selection.item.medicalKits}</strong> · Generators:{' '}
              <strong>{selection.item.generatorUnits}</strong>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
