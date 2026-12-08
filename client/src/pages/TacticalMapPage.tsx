import type { DashboardSnapshotResponse } from '@reliefmesh/shared';
import { SimulatedBadge } from '../components/StatusBadges';
import { TacticalMapSvg } from '../components/TacticalMapSvg';

export function TacticalMapPage({ dashboard }: { dashboard: DashboardSnapshotResponse }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Live Tactical Map
            <SimulatedBadge label="SIMULATED TACTICAL ENVIRONMENT" />
          </h1>
          <p className="page-subtitle">
            Interactive SVG sector topology showing simulated weather hazards, blocked/flooded roads, fleet symbols, shelters, depots, and risk-aware routes.
          </p>
        </div>
      </div>

      <TacticalMapSvg dashboard={dashboard} />
    </div>
  );
}
