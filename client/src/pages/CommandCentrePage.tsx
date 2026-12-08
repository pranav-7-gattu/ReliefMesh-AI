import type {
  AnalyticsComparisonResponse,
  DashboardSnapshotResponse,
} from '@reliefmesh/shared';
import type { PageId } from '../components/NavRail';
import {
  GenericStatusBadge,
  SeverityBadge,
  SimulatedBadge,
} from '../components/StatusBadges';

interface CommandCentrePageProps {
  dashboard: DashboardSnapshotResponse;
  analytics: AnalyticsComparisonResponse | null;
  busyAction: string | null;
  onNavigate: (page: PageId) => void;
  onRunCycle: () => void;
}

export function CommandCentrePage({
  dashboard,
  analytics,
  busyAction,
  onNavigate,
  onRunCycle,
}: CommandCentrePageProps) {
  const { kpis, simulation, latestActionPlan, recentDecisions, recentEvents, incidents } = dashboard;
  const criticalIncidents = incidents.filter((i) => i.status !== 'resolved' && i.severity === 'P1');
  const pendingProposals = dashboard.proposals.filter((p) => p.status === 'pending_approval');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Command Centre
            <SimulatedBadge label="SIMULATED OPERATIONS" />
          </h1>
          <p className="page-subtitle">
            Active Scenario: <strong>{simulation.name}</strong> · Simulated Clock:{' '}
            {new Date(simulation.simulatedTimeIso).toLocaleString()} (Tick #{simulation.tickCount})
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyAction !== null}
            onClick={onRunCycle}
          >
            {busyAction === 'run-cycle' ? 'Running 6 Agents...' : 'Run 6-Agent Cycle'}
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('map')}>
            Open Live Map
          </button>
          {pendingProposals.length > 0 && (
            <button type="button" className="btn btn-warn" onClick={() => onNavigate('dispatch')}>
              Review {pendingProposals.length} Pending Approval(s)
            </button>
          )}
        </div>
      </div>

      {/* Live Computed KPI Strip */}
      <section className="kpi-grid" aria-label="Operational KPIs">
        <div className="kpi-card">
          <span className="kpi-label">Total Incidents</span>
          <span className="kpi-value">{kpis.totalIncidents}</span>
          <span className="kpi-note">{kpis.openIncidents} active · {kpis.resolvedIncidents} resolved</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Critical (P1)</span>
          <span className="kpi-value" style={{ color: kpis.criticalP1Count > 0 ? 'var(--red)' : 'var(--green)' }}>
            {kpis.criticalP1Count}
          </span>
          <span className="kpi-note">Life-safety priority</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Available Vehicles</span>
          <span className="kpi-value" style={{ color: 'var(--cyan)' }}>
            {kpis.availableVehiclesCount} / {kpis.totalVehiclesCount}
          </span>
          <span className="kpi-note">{kpis.activeDispatchesCount} active dispatches</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Pending Approvals</span>
          <span className="kpi-value" style={{ color: kpis.pendingProposalsCount > 0 ? 'var(--amber)' : 'var(--text-primary)' }}>
            {kpis.pendingProposalsCount}
          </span>
          <span className="kpi-note">Human gate required</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Population Served</span>
          <span className="kpi-value" style={{ color: 'var(--green)' }}>
            {analytics ? analytics.afterCurrent.populationServed.toLocaleString() : '0'}
          </span>
          <span className="kpi-note">
            {analytics ? `${analytics.afterCurrent.vulnerablePopulationServed.toLocaleString()} vulnerable` : 'Calculated from SQLite'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Shelter Occupancy</span>
          <span className="kpi-value">{kpis.shelterOccupancyPct}%</span>
          <span className="kpi-note">{kpis.blockedRoadsCount} blocked corridor(s)</span>
        </div>
      </section>

      {/* Critical Alerts + Latest Coordination Action Plan */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Critical Alerts (P1 &amp; Road Blockages)</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('incidents')}>
              Manage Incidents
            </button>
          </div>
          {criticalIncidents.length === 0 && kpis.blockedRoadsCount === 0 ? (
            <div className="empty-state">No active P1 critical alerts or blocked corridors.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {criticalIncidents.map((inc) => (
                <div
                  key={inc.id}
                  style={{
                    padding: '0.6rem 0.75rem',
                    borderRadius: '6px',
                    background: 'var(--red-dim)',
                    border: '1px solid rgba(248,113,113,0.35)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <SeverityBadge severity={inc.severity} />
                      <strong>{inc.title}</strong>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {inc.peopleAffected} affected ({inc.vulnerableAffected} vulnerable) · Priority {inc.priorityScore.toFixed(1)}
                    </div>
                  </div>
                  <GenericStatusBadge value={inc.status} />
                </div>
              ))}
              {dashboard.roads
                .filter((r) => r.condition === 'blocked')
                .map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '0.5rem 0.75rem',
                      borderRadius: '6px',
                      background: 'var(--amber-dim)',
                      border: '1px solid rgba(251,191,36,0.35)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <strong>Blocked Corridor:</strong> {r.name} — {r.blockageReason ?? 'Impassable (Simulated)'}
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Latest Coordination Action Plan</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('agents')}>
              Open Control Room
            </button>
          </div>
          {latestActionPlan ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <p style={{ margin: 0, fontSize: '0.86rem' }}>{latestActionPlan.summary}</p>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Conflicts Resolved: <strong>{latestActionPlan.conflictsDetectedCount}</strong> · Proposals Staged:{' '}
                <strong>{latestActionPlan.proposalsCreatedCount}</strong>
              </div>
              {latestActionPlan.conflictsResolved.slice(0, 3).map((c, idx) => (
                <div
                  key={`${c.resourceId}-${idx}`}
                  style={{
                    fontSize: '0.78rem',
                    padding: '0.45rem 0.6rem',
                    background: 'var(--bg-panel)',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {c.resolution}
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              No orchestration cycle has run yet for this scenario. Click &ldquo;Run 6-Agent Cycle&rdquo; to evaluate incidents and stage dispatch proposals.
            </div>
          )}
        </section>
      </div>

      {/* Latest AI Agent Decisions + Recent Emergency Events */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Latest AI Agent Decisions</h2>
            <SimulatedBadge label="SIMULATED DECISIONS" />
          </div>
          {recentDecisions.length === 0 ? (
            <div className="empty-state">No agent decisions recorded yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDecisions.slice(0, 6).map((d) => (
                    <tr key={d.id}>
                      <td>
                        <span className="badge badge-cyan">{d.agentName}</span>
                      </td>
                      <td>
                        <div>{d.decisionSummary}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{d.rationale}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Recent Emergency Events</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('simulator')}>
              View Full Logs
            </button>
          </div>
          {recentEvents.length === 0 ? (
            <div className="empty-state">No emergency events logged yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '300px', overflowY: 'auto' }}>
              {recentEvents.slice(0, 10).map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    padding: '0.5rem 0.65rem',
                    borderRadius: '6px',
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.8rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.15rem' }}>
                    <span className={`badge ${ev.level === 'critical' ? 'badge-red' : ev.level === 'warn' ? 'badge-amber' : 'badge-cyan'}`}>
                      {ev.category.toUpperCase()}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {new Date(ev.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div>{ev.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
