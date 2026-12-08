import type { DashboardSnapshotResponse, DispatchProposalRecord } from '@reliefmesh/shared';
import {
  GenericStatusBadge,
  HazardBadge,
  RoadConditionBadge,
  SeverityBadge,
  ShelterStatusBadge,
  SimulatedBadge,
} from '../StatusBadges';
import type { MapSelection } from './mapGeometry';

interface SelectableRouteItem {
  id: string;
  label: string;
  variant: 'approved' | 'proposed' | 'risky_alt';
  route: NonNullable<Extract<MapSelection, { kind: 'route' }>>['item']['route'];
  etaMin: number;
  safetyExplanation: string;
  incidentTitle: string;
  vehicleCallsign: string;
}

interface MapInspectorProps {
  dashboard: DashboardSnapshotResponse;
  selection: MapSelection;
  routes: SelectableRouteItem[];
  onSelectRoute: (routeItem: SelectableRouteItem) => void;
  onClose: () => void;
}

export function MapInspector({
  dashboard,
  selection,
  routes,
  onSelectRoute,
  onClose,
}: MapInspectorProps) {
  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));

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

  return (
    <aside className="card map-inspector" aria-label="Selected tactical object inspector">
      <div className="card-header">
        <div>
          <h2 className="card-title">Map Inspector</h2>
          <p className="card-subtitle">Simulated telemetry &amp; route analysis</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <SimulatedBadge label="SIMULATED" />
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Collapse inspector">
            Hide
          </button>
        </div>
      </div>

      {!selection && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="empty-state">
            Click any incident, vehicle, shelter, depot, road segment, sector, or dispatch route on the map to inspect details.
          </div>

          {routes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <strong style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                Inspect Dispatch &amp; Proposed Routes ({routes.length})
              </strong>
              {routes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="summary-box"
                  style={{ cursor: 'pointer', textAlign: 'left' }}
                  onClick={() => onSelectRoute(r)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.8rem' }}>{r.label}</strong>
                    <span
                      className={`badge ${
                        r.variant === 'approved'
                          ? 'badge-green'
                          : r.variant === 'risky_alt'
                            ? 'badge-orange'
                            : 'badge-cyan'
                      }`}
                    >
                      {r.variant === 'approved' ? 'ACTIVE' : r.variant === 'risky_alt' ? 'RISKY ALT' : 'PROPOSED'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {r.incidentTitle} · ETA {r.etaMin} min · Risk {r.route.totalRiskScore}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {selection?.kind === 'route' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
            <strong>{selection.item.label}</strong>
            <span
              className={`badge ${
                selection.item.variant === 'approved'
                  ? 'badge-green'
                  : selection.item.variant === 'risky_alt'
                    ? 'badge-orange'
                    : 'badge-cyan'
              }`}
            >
              {selection.item.variant === 'approved'
                ? 'SAFE / ACTIVE'
                : selection.item.variant === 'risky_alt'
                  ? 'RISKY ALT'
                  : 'PROPOSED SAFE'}
            </span>
          </div>

          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Incident: <strong>{selection.item.incidentTitle}</strong></div>
            <div>Unit: <strong>{selection.item.vehicleCallsign}</strong> ({selection.item.route.mode})</div>
            <div>ETA: <strong>{selection.item.etaMin} min</strong> · Risk Score: <strong>{selection.item.route.totalRiskScore}</strong></div>
            <div>Distance: <strong>Not modeled</strong> (sector-time graph · {selection.item.route.steps.length} hop(s))</div>
          </div>

          <div>
            <strong style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Road Conditions &amp; Hazard Exposure
            </strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.35rem' }}>
              {selection.item.route.steps.map((st, idx) => (
                <div key={`${st.roadSegmentId ?? idx}-${idx}`} className="summary-box" style={{ fontSize: '0.76rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{st.roadName}</strong>
                    <span className={`badge ${st.condition === 'blocked' ? 'badge-red' : st.condition === 'flooded' ? 'badge-orange' : st.condition === 'congested' ? 'badge-amber' : 'badge-green'}`}>
                      {st.condition.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Segment Time: {st.estimatedTimeMin} min · Hazard Exposure: {Math.round(st.edgeRisk * 100)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="summary-box" style={{ borderColor: 'rgba(26, 115, 232, 0.25)', background: 'var(--blue-dim)' }}>
            <strong style={{ fontSize: '0.76rem', color: 'var(--blue)' }}>Routing Agent Explanation</strong>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-primary)' }}>
              {selection.item.safetyExplanation}
            </p>
          </div>
        </div>
      )}

      {selection?.kind === 'incident' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <SeverityBadge severity={selection.item.severity} />
            <GenericStatusBadge value={selection.item.status} />
          </div>
          <strong>{selection.item.title}</strong>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            {selection.item.description}
          </p>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Sector: <strong>{sectorMap.get(selection.item.sectorId)?.name ?? selection.item.sectorId}</strong></div>
            <div>Priority Score: <strong>{selection.item.priorityScore.toFixed(1)} / 100</strong></div>
            <div>Affected: <strong>{selection.item.peopleAffected}</strong> ({selection.item.vulnerableAffected} vulnerable)</div>
          </div>
          {relatedProposal && (
            <div className="summary-box" style={{ background: 'var(--blue-dim)', borderColor: 'rgba(26, 115, 232, 0.25)' }}>
              <strong style={{ fontSize: '0.76rem', color: 'var(--blue)' }}>Proposed Route Safety Note</strong>
              <p style={{ margin: 0, fontSize: '0.78rem' }}>{relatedProposal.safetyExplanation}</p>
            </div>
          )}
        </div>
      )}

      {selection?.kind === 'vehicle' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{selection.item.callsign}</strong>
            <GenericStatusBadge value={selection.item.status} />
          </div>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Type: <strong>{selection.item.unitType.replace('_', ' ')}</strong></div>
            <div>Sector: <strong>{sectorMap.get(selection.item.currentSectorId)?.code ?? selection.item.currentSectorId}</strong></div>
            <div>Fuel: <strong>{selection.item.fuelPct}%</strong> · Capacity: <strong>{selection.item.capacity}</strong></div>
          </div>
          {selection.item.route && (
            <div className="summary-box" style={{ background: 'var(--green-dim)' }}>
              <strong style={{ fontSize: '0.76rem', color: 'var(--green)' }}>
                Active Route ({selection.item.route.mode})
              </strong>
              <div style={{ fontSize: '0.78rem' }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{selection.item.name}</strong>
            <RoadConditionBadge condition={selection.item.condition} />
          </div>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>
              Corridor:{' '}
              <strong>
                {sectorMap.get(selection.item.fromSectorId)?.code ?? selection.item.fromSectorId} ↔{' '}
                {sectorMap.get(selection.item.toSectorId)?.code ?? selection.item.toSectorId}
              </strong>
            </div>
            <div>Base Travel Time: <strong>{selection.item.baseTimeMin} min</strong></div>
            <div>Flood Severity: <strong>{Math.round(selection.item.floodSeverity * 100)}%</strong></div>
            <div>Environmental Risk: <strong>{Math.round(selection.item.envRisk * 100)}%</strong></div>
          </div>
          {selection.item.blockageReason && (
            <div className="alert-row critical" style={{ fontSize: '0.78rem' }}>
              <span>{selection.item.blockageReason}</span>
            </div>
          )}
        </div>
      )}

      {selection?.kind === 'sector' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{selection.item.code} — {selection.item.name}</strong>
            <HazardBadge level={selection.item.hazardLevel} />
          </div>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Population: <strong>{selection.item.populationEst.toLocaleString()}</strong> ({selection.item.vulnerablePopEst.toLocaleString()} vulnerable)</div>
            <div>Power: <strong>{selection.item.powerStatus}</strong> · Comms: <strong>{selection.item.commsStatus}</strong></div>
            {selection.weather && (
              <div>
                Weather: <strong>{selection.weather.condition}</strong> · Wind {selection.weather.windKph} km/h · Flood {selection.weather.floodDepthM} m
              </div>
            )}
          </div>
        </div>
      )}

      {selection?.kind === 'shelter' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{selection.item.name}</strong>
            <ShelterStatusBadge status={selection.item.status} />
          </div>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Occupancy: <strong>{selection.item.occupancyCurrent} / {selection.item.capacityTotal}</strong></div>
            <div>Medical Beds: <strong>{selection.item.medicalBedsUsed} / {selection.item.medicalBedsTotal}</strong></div>
            <div>Water: <strong>{selection.item.waterPct}%</strong> · Power: <strong>{selection.item.powerPct}%</strong></div>
          </div>
        </div>
      )}

      {selection?.kind === 'depot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <strong>{selection.item.name}</strong>
          <div className="summary-box" style={{ fontSize: '0.8rem' }}>
            <div>Food Units: <strong>{selection.item.foodUnits}</strong></div>
            <div>Water Units: <strong>{selection.item.waterUnits}</strong></div>
            <div>Medical Kits: <strong>{selection.item.medicalKits}</strong></div>
            <div>Generators: <strong>{selection.item.generatorUnits}</strong></div>
          </div>
        </div>
      )}
    </aside>
  );
}
