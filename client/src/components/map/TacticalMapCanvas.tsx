import { useEffect, useRef, useState } from 'react';
import type { DashboardSnapshotResponse } from '@reliefmesh/shared';
import { SimulatedBadge } from '../StatusBadges';
import {
  CartographicVehicleMarker,
  DepotMarkerSvg,
  IncidentPinSvg,
  ShelterMarkerSvg,
} from './MapIcons';
import { MapInspector } from './MapInspector';
import {
  buildSelectableRoutes,
  computeRoutePoints,
  getScenarioWaterPath,
  resolveMarkerCollisions,
  sectorCenter,
  type MapLayerState,
  type MapSelection,
} from './mapGeometry';

type QuickFilter = 'all' | 'p1' | 'blocked' | 'routes';

interface TacticalMapCanvasProps {
  dashboard: DashboardSnapshotResponse;
  initialLayers?: Partial<MapLayerState>;
}

const LAYER_LABELS: Array<{ key: keyof MapLayerState; label: string }> = [
  { key: 'sectors', label: 'Sectors' },
  { key: 'waterFloods', label: 'Water & Floods' },
  { key: 'roads', label: 'Roads' },
  { key: 'routes', label: 'Routes' },
  { key: 'vehicles', label: 'Vehicles' },
  { key: 'incidents', label: 'Incidents' },
  { key: 'shelters', label: 'Shelters' },
  { key: 'depots', label: 'Depots' },
];

export function TacticalMapCanvas({ dashboard, initialLayers }: TacticalMapCanvasProps) {
  const [layers, setLayers] = useState<MapLayerState>({
    sectors: true,
    waterFloods: true,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [selection, setSelection] = useState<MapSelection>(null);

  const svgViewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Non-passive mouse-wheel zoom handler (avoids passive listener warnings)
  useEffect(() => {
    const el = svgViewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setZoom((z) => Math.max(0.7, Math.min(2.4, Math.round((z + delta) * 100) / 100)));
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));
  const weatherMap = new Map(dashboard.weather.map((w) => [w.sectorId, w]));
  const q = searchQuery.trim().toLowerCase();

  const toggleLayer = (key: keyof MapLayerState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectObject = (next: MapSelection) => {
    setSelection(next);
    setInspectorOpen(true);
  };

  const selectableRoutes = buildSelectableRoutes({
    dispatches: dashboard.dispatches,
    proposals: dashboard.proposals,
    incidents: dashboard.incidents,
    vehicles: dashboard.vehicles,
  });

  // Deterministic collision avoidance across shelters, depots, incidents, and vehicles
  const shelterEntries = dashboard.shelters
    .filter((sh) => !q || sh.name.toLowerCase().includes(q))
    .map((sh) => ({ id: sh.id, item: sh, x: sh.posX, y: sh.posY }));
  const positionedShelters = resolveMarkerCollisions(shelterEntries, [], 34);

  const depotEntries = dashboard.depots
    .filter((d) => !q || d.name.toLowerCase().includes(q))
    .map((d) => {
      const sec = sectorMap.get(d.sectorId);
      const c = sec ? sectorCenter(sec) : { x: 200, y: 265 };
      return { id: d.id, item: d, x: c.x + 108, y: c.y + 42 };
    });
  const positionedDepots = resolveMarkerCollisions(
    depotEntries,
    positionedShelters.map((s) => ({ x: s.x, y: s.y })),
    32
  );

  const filteredIncidents = dashboard.incidents.filter((inc) => {
    if (quickFilter === 'p1' && inc.severity !== 'P1') return false;
    if (q && !inc.title.toLowerCase().includes(q) && !inc.category.toLowerCase().includes(q)) return false;
    return true;
  });
  const positionedIncidents = resolveMarkerCollisions(
    filteredIncidents.map((inc) => ({ id: inc.id, item: inc, x: inc.posX, y: inc.posY })),
    [...positionedShelters, ...positionedDepots].map((m) => ({ x: m.x, y: m.y })),
    42
  );

  const filteredVehicles = dashboard.vehicles.filter((v) => {
    if (q && !v.callsign.toLowerCase().includes(q) && !v.unitType.toLowerCase().includes(q)) return false;
    return true;
  });
  const positionedVehicles = resolveMarkerCollisions(
    filteredVehicles.map((v) => ({ id: v.id, item: v, x: v.posX, y: v.posY })),
    [...positionedShelters, ...positionedDepots, ...positionedIncidents].map((m) => ({ x: m.x, y: m.y })),
    44
  );

  const viewWidth = 740 / zoom;
  const viewHeight = 520 / zoom;
  const viewX = (740 - viewWidth) / 2 - pan.x;
  const viewY = (520 - viewHeight) / 2 - pan.y;

  const waterPath = getScenarioWaterPath(dashboard.simulation.scenarioType);

  return (
    <div className={`map-layout ${inspectorOpen ? '' : 'inspector-collapsed'}`}>
      <div className="map-frame light-carto">
        {/* Compact Top Map Toolbar */}
        <div className="map-toolbar light-carto-toolbar">
          <div className="map-search-group">
            <input
              type="search"
              aria-label="Search map objects"
              className="input map-search-input"
              placeholder="Search incident, unit, road, sector..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <div className="tab-strip" role="group" aria-label="Quick map filters">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'p1', label: 'P1' },
                  { id: 'blocked', label: 'Blocked' },
                  { id: 'routes', label: 'Routes' },
                ] as Array<{ id: QuickFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`tab-btn ${quickFilter === f.id ? 'active' : ''}`}
                  onClick={() => setQuickFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="layer-toggles" role="group" aria-label="Map layer controls">
            {LAYER_LABELS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={layers[key]}
                className={`layer-chip light-chip ${layers[key] ? 'on' : ''}`}
                onClick={() => toggleLayer(key)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setInspectorOpen((o) => !o)}
            >
              {inspectorOpen ? 'Hide Inspector' : 'Open Inspector'}
            </button>
          </div>
        </div>

        {/* Cartographic SVG Viewport */}
        <div ref={svgViewportRef} className="map-canvas-container">
          <div className="map-floating-badge">
            <SimulatedBadge label="SIMULATED CARTOGRAPHIC ENVIRONMENT" />
          </div>

          <svg
            viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
            className="map-svg-canvas"
            role="img"
            aria-label="Simulated Google Maps inspired emergency tactical map"
            onPointerDown={(e) => {
              dragRef.current = {
                active: true,
                moved: false,
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const dx = e.clientX - dragRef.current.startX;
              const dy = e.clientY - dragRef.current.startY;
              if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
                dragRef.current.moved = true;
              }
              setPan({
                x: dragRef.current.origX + dx / zoom,
                y: dragRef.current.origY + dy / zoom,
              });
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
              setTimeout(() => {
                dragRef.current.moved = false;
              }, 0);
            }}
            onPointerLeave={() => {
              dragRef.current.active = false;
              setTimeout(() => {
                dragRef.current.moved = false;
              }, 0);
            }}
          >
            <defs>
              {/* Subtle Google-Maps-style local street block grid */}
              <pattern id="city-streets" width="44" height="44" patternUnits="userSpaceOnUse">
                <rect width="44" height="44" fill="#eef2f6" />
                <path d="M 44 0 L 0 0 0 44" fill="none" stroke="#ffffff" strokeWidth="2.2" />
                <path d="M 22 0 L 22 44 M 0 22 L 44 22" fill="none" stroke="#f8fafc" strokeWidth="1" />
              </pattern>
              <pattern id="flood-stripes" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(2, 132, 199, 0.25)" strokeWidth="3" />
              </pattern>
            </defs>

            {/* Light neutral cartographic landbase */}
            <rect x="-500" y="-500" width="1800" height="1600" fill="url(#city-streets)" />

            {/* Water & Dynamic Flood Zones */}
            {layers.waterFloods && (
              <g>
                <path
                  d={waterPath}
                  fill="#bae6fd"
                  stroke="#7dd3fc"
                  strokeWidth="2"
                />
                {dashboard.sectors.map((sec) => {
                  const wx = weatherMap.get(sec.id);
                  if (!wx || wx.floodDepthM < 0.25) return null;
                  const c = sectorCenter(sec);
                  return (
                    <g key={`flood-${sec.id}`}>
                      <ellipse
                        cx={c.x}
                        cy={c.y + 8}
                        rx={128}
                        ry={56}
                        fill="url(#flood-stripes)"
                        stroke="rgba(14, 116, 144, 0.35)"
                        strokeWidth="1.2"
                        strokeDasharray="4 3"
                      />
                      <rect
                        x={c.x + 56}
                        y={c.y - 64}
                        width="82"
                        height="16"
                        rx="4"
                        fill="#e0f2fe"
                        stroke="#7dd3fc"
                        strokeWidth="0.9"
                      />
                      <text x={c.x + 97} y={c.y - 53} textAnchor="middle" fill="#0369a1" fontSize="8" fontWeight="700">
                        Flood {wx.floodDepthM}m
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* Sector Boundaries & District Labels */}
            {layers.sectors &&
              dashboard.sectors.map((sec) => {
                const c = sectorCenter(sec);
                const wx = weatherMap.get(sec.id) ?? null;
                const isSelected = selection?.kind === 'sector' && selection.item.id === sec.id;
                const dimmed = q && !sec.name.toLowerCase().includes(q) && !sec.code.toLowerCase().includes(q);
                const hazColor =
                  sec.hazardLevel === 'severe'
                    ? '#dc2626'
                    : sec.hazardLevel === 'high'
                      ? '#ea580c'
                      : sec.hazardLevel === 'moderate'
                        ? '#b45309'
                        : '#15803d';

                return (
                  <g
                    key={sec.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Sector ${sec.code} ${sec.name}`}
                    opacity={dimmed ? 0.45 : 1}
                    onClick={() => {
                      if (!dragRef.current.moved) selectObject({ kind: 'sector', item: sec, weather: wx });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectObject({ kind: 'sector', item: sec, weather: wx });
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={c.x - 154}
                      y={c.y - 72}
                      width="308"
                      height="144"
                      rx="10"
                      fill={isSelected ? 'rgba(26, 115, 232, 0.06)' : 'rgba(255, 255, 255, 0.35)'}
                      stroke={isSelected ? '#1a73e8' : '#cbd5e1'}
                      strokeWidth={isSelected ? 2.4 : 1.2}
                      strokeDasharray={isSelected ? undefined : '5 4'}
                    />
                    <text
                      x={c.x - 144}
                      y={c.y - 54}
                      fill="#334155"
                      fontSize="10.2"
                      fontWeight="700"
                      letterSpacing="0.03em"
                    >
                      {sec.code} · {sec.name.toUpperCase()}
                    </text>
                    <text x={c.x - 144} y={c.y - 42} fill={hazColor} fontSize="8" fontWeight="700">
                      HAZARD: {sec.hazardLevel.toUpperCase()} · PWR: {sec.powerStatus.toUpperCase()}
                    </text>
                  </g>
                );
              })}

            {/* Road Network Hierarchy (Casing + White Road Surface + Condition Stripe + Pills) */}
            {layers.roads &&
              dashboard.roads
                .filter((r) => (quickFilter === 'blocked' ? r.condition === 'blocked' : true))
                .map((road) => {
                  const from = sectorMap.get(road.fromSectorId);
                  const to = sectorMap.get(road.toSectorId);
                  if (!from || !to) return null;
                  const p1 = sectorCenter(from);
                  const p2 = sectorCenter(to);
                  const isLongVerticalBypass =
                    from.gridX === to.gridX && Math.abs(to.gridY - from.gridY) > 1;
                  const ctrlX = isLongVerticalBypass ? p1.x + (from.gridX === 1 ? 155 : -155) : (p1.x + p2.x) / 2;
                  const ctrlY = (p1.y + p2.y) / 2;
                  const dPath = isLongVerticalBypass
                    ? `M ${p1.x} ${p1.y} Q ${ctrlX} ${ctrlY} ${p2.x} ${p2.y}`
                    : `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
                  // Quadratic Bezier midpoint at t=0.5 is 0.25*p1 + 0.5*ctrl + 0.25*p2
                  const mx = isLongVerticalBypass ? 0.25 * p1.x + 0.5 * ctrlX + 0.25 * p2.x : (p1.x + p2.x) / 2;
                  const my = (p1.y + p2.y) / 2;
                  const isVertical = from.gridX === to.gridX;
                  const pillY = road.condition === 'blocked' ? my - 17 : isVertical ? my : my - 10;
                  const isSelected = selection?.kind === 'road' && selection.item.id === road.id;

                  const conditionStroke =
                    road.condition === 'blocked'
                      ? '#dc2626'
                      : road.condition === 'flooded'
                        ? '#ea580c'
                        : road.condition === 'congested'
                          ? '#f59e0b'
                          : '#94a3b8';

                  return (
                    <g
                      key={road.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Road ${road.name} condition ${road.condition}`}
                      onClick={() => {
                        if (!dragRef.current.moved) selectObject({ kind: 'road', item: road });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectObject({ kind: 'road', item: road });
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      {/* Outer road casing */}
                      <path
                        d={dPath}
                        fill="none"
                        stroke={isSelected ? '#1a73e8' : '#cbd5e1'}
                        strokeWidth={isSelected ? 11 : 9}
                        strokeLinecap="round"
                      />
                      {/* Clean white Google-Maps road surface */}
                      <path
                        d={dPath}
                        fill="none"
                        stroke={road.condition === 'blocked' ? '#fee2e2' : '#ffffff'}
                        strokeWidth="6.5"
                        strokeLinecap="round"
                      />
                      {/* Traffic / Hazard condition stripe */}
                      {road.condition !== 'clear' && (
                        <path
                          d={dPath}
                          fill="none"
                          stroke={conditionStroke}
                          strokeWidth="2.8"
                          strokeDasharray={
                            road.condition === 'blocked'
                              ? '6 5'
                              : road.condition === 'flooded'
                                ? '9 4'
                                : '4 4'
                          }
                          strokeLinecap="round"
                        />
                      )}
                      {/* Invisible wide hit area */}
                      <path d={dPath} fill="none" stroke="transparent" strokeWidth="16" />

                      {/* Blocked corridor circular "Road Closed" sign */}
                      {road.condition === 'blocked' && (
                        <g transform={`translate(${mx}, ${my})`}>
                          <circle r="9.5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.8" />
                          <rect x="-5" y="-1.5" width="10" height="3" rx="1" fill="#ffffff" />
                        </g>
                      )}

                      {/* Crisp readable road pill */}
                      <g transform={`translate(${mx}, ${pillY})`}>
                        <rect
                          x="-48"
                          y="-8"
                          width="96"
                          height="14"
                          rx="4"
                          fill="#ffffff"
                          stroke={isSelected ? '#1a73e8' : '#cbd5e1'}
                          strokeWidth="0.9"
                        />
                        <text x="0" y="1.5" textAnchor="middle" fill="#334155" fontSize="7.6" fontWeight="600">
                          {road.name}
                        </text>
                      </g>
                    </g>
                  );
                })}

            {/* Sector Road Intersections */}
            {layers.roads &&
              dashboard.sectors.map((sec) => {
                const c = sectorCenter(sec);
                return (
                  <circle
                    key={`node-${sec.id}`}
                    cx={c.x}
                    cy={c.y}
                    r="5.5"
                    fill="#ffffff"
                    stroke="#94a3b8"
                    strokeWidth="2"
                  />
                );
              })}

            {/* Selectable Dispatch & Proposed Routes */}
            {(layers.routes || quickFilter === 'routes') &&
              selectableRoutes.map((r) => {
                const pts = computeRoutePoints(r.route.sectorIds, sectorMap);
                if (!pts) return null;
                const isSelected = selection?.kind === 'route' && selection.item.id === r.id;
                const stroke =
                  r.variant === 'approved'
                    ? '#16a34a'
                    : r.variant === 'risky_alt'
                      ? '#ea580c'
                      : '#1a73e8';
                const dash =
                  r.variant === 'approved'
                    ? undefined
                    : r.variant === 'risky_alt'
                      ? '3 5'
                      : '8 5';

                return (
                  <g
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${r.label} route`}
                    onClick={() => {
                      if (!dragRef.current.moved) selectObject({ kind: 'route', item: r });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectObject({ kind: 'route', item: r });
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {isSelected && (
                      <polyline
                        points={pts}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth="8.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.25}
                      />
                    )}
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected ? 5.5 : 4}
                      strokeDasharray={dash}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Wide hit line for reliable route clicking */}
                    <polyline points={pts} fill="none" stroke="transparent" strokeWidth="15" />
                  </g>
                );
              })}

            {/* Supply Depots */}
            {layers.depots &&
              positionedDepots.map(({ item: dep, x, y, wasOffset, anchorX, anchorY }) => (
                <g
                  key={dep.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Supply depot ${dep.name}`}
                  onClick={() => {
                    if (!dragRef.current.moved) selectObject({ kind: 'depot', item: dep });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectObject({ kind: 'depot', item: dep });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {wasOffset && (
                    <line x1={anchorX} y1={anchorY} x2={x} y2={y} stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2" />
                  )}
                  <DepotMarkerSvg
                    x={x}
                    y={y}
                    selected={selection?.kind === 'depot' && selection.item.id === dep.id}
                  />
                </g>
              ))}

            {/* Shelters */}
            {layers.shelters &&
              positionedShelters.map(({ item: sh, x, y, wasOffset, anchorX, anchorY }) => {
                const occPct = Math.round((sh.occupancyCurrent / sh.capacityTotal) * 100);
                return (
                  <g
                    key={sh.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Shelter ${sh.name}`}
                    onClick={() => {
                      if (!dragRef.current.moved) selectObject({ kind: 'shelter', item: sh });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectObject({ kind: 'shelter', item: sh });
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {wasOffset && (
                      <line x1={anchorX} y1={anchorY} x2={x} y2={y} stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2" />
                    )}
                    <ShelterMarkerSvg
                      name={sh.name}
                      occPct={occPct}
                      status={sh.status}
                      x={x}
                      y={y}
                      selected={selection?.kind === 'shelter' && selection.item.id === sh.id}
                    />
                  </g>
                );
              })}

            {/* Incidents */}
            {layers.incidents &&
              positionedIncidents.map(({ item: inc, x, y, wasOffset, anchorX, anchorY }) => (
                <g
                  key={inc.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Incident ${inc.severity} ${inc.title}`}
                  onClick={() => {
                    if (!dragRef.current.moved) selectObject({ kind: 'incident', item: inc });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectObject({ kind: 'incident', item: inc });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {wasOffset && (
                    <line x1={anchorX} y1={anchorY} x2={x} y2={y} stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2" />
                  )}
                  <IncidentPinSvg
                    severity={inc.severity}
                    resolved={inc.status === 'resolved'}
                    selected={selection?.kind === 'incident' && selection.item.id === inc.id}
                    x={x}
                    y={y}
                  />
                </g>
              ))}

            {/* Fleet Vehicles */}
            {layers.vehicles &&
              positionedVehicles.map(({ item: veh, x, y, wasOffset, anchorX, anchorY }) => (
                <g
                  key={veh.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Vehicle ${veh.callsign} ${veh.unitType}`}
                  onClick={() => {
                    if (!dragRef.current.moved) selectObject({ kind: 'vehicle', item: veh });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectObject({ kind: 'vehicle', item: veh });
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {wasOffset && (
                    <line x1={anchorX} y1={anchorY} x2={x} y2={y} stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2" />
                  )}
                  <CartographicVehicleMarker
                    unitType={veh.unitType}
                    callsign={veh.callsign}
                    active={veh.status === 'en_route' || veh.status === 'on_scene'}
                    selected={selection?.kind === 'vehicle' && selection.item.id === veh.id}
                    x={x}
                    y={y}
                  />
                </g>
              ))}
          </svg>

          {/* Floating Google-Maps-style bottom-right zoom & reset controls */}
          <div className="map-zoom-dock" role="group" aria-label="Map zoom controls">
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.2) * 100) / 100))}
            >
              +
            </button>
            <span className="map-zoom-readout">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.7, Math.round((z - 0.2) * 100) / 100))}
            >
              -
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

        {/* Clean Bottom Legend */}
        <div className="map-legend">
          <span><strong style={{ color: '#16a34a' }}>━━</strong> Safe / Approved Dispatch</span>
          <span><strong style={{ color: '#1a73e8' }}>┄┄</strong> Proposed Safe Route</span>
          <span><strong style={{ color: '#ea580c' }}>···</strong> Risky Faster Alt</span>
          <span><strong style={{ color: '#dc2626' }}>⛔</strong> Blocked Corridor</span>
          <span><strong style={{ color: '#0284c7' }}>〰</strong> Water / Flood Zone</span>
          <span>● Incident Pin (P1–P4)</span>
          <span>⬠ Shelter · ▢ Depot</span>
        </div>
      </div>

      {inspectorOpen && (
        <MapInspector
          dashboard={dashboard}
          selection={selection}
          routes={selectableRoutes}
          onSelectRoute={(r) => selectObject({ kind: 'route', item: r })}
          onClose={() => setInspectorOpen(false)}
        />
      )}
    </div>
  );
}
