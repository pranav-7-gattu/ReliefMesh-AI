import type { DashboardSnapshotResponse } from '@reliefmesh/shared';
import { SimulatedBadge } from '../components/StatusBadges';
import { TacticalMapCanvas } from '../components/map/TacticalMapCanvas';

export function TacticalMapPage({ dashboard }: { dashboard: DashboardSnapshotResponse }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Live Tactical Map
            <SimulatedBadge label="SIMULATED TACTICAL ENVIRONMENT" />
          </h1>
          <p className="page-subtitle">
            {dashboard.simulation.name} · Fictional local operational grid (Tick #{dashboard.simulation.tickCount}) ·
            Drag to pan, scroll or click +/− to zoom, and select markers or routes to inspect.
          </p>
        </div>
      </div>

      <TacticalMapCanvas dashboard={dashboard} />
    </div>
  );
}
