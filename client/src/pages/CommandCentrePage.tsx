import type {
  AgentName,
  AnalyticsComparisonResponse,
  DashboardSnapshotResponse,
} from '@reliefmesh/shared';
import { KpiIcon } from '../components/Icons';
import type { PageId } from '../components/NavRail';
import {
  GenericStatusBadge,
  SeverityBadge,
  SimulatedBadge,
} from '../components/StatusBadges';
import { KpiStatCard } from '../components/ui/KpiStatCard';
import { SectionCard } from '../components/ui/SectionCard';

const SIX_AGENT_STAGES: Array<{ name: AgentName; shortLabel: string }> = [
  { name: 'PriorityAgent', shortLabel: '1. Priority' },
  { name: 'HazardAgent', shortLabel: '2. Hazard' },
  { name: 'RoutingAgent', shortLabel: '3. Routing' },
  { name: 'DispatchAgent', shortLabel: '4. Dispatch' },
  { name: 'ShelterAgent', shortLabel: '5. Shelter' },
  { name: 'CoordinationAgent', shortLabel: '6. Coordination' },
];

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
  const { kpis, simulation, latestActionPlan, recentDecisions, recentEvents, incidents, proposals } = dashboard;
  const criticalIncidents = incidents.filter((i) => i.status !== 'resolved' && i.severity === 'P1');
  const blockedRoads = dashboard.roads.filter((r) => r.condition === 'blocked');
  const pendingProposals = proposals.filter((p) => p.status === 'pending_approval');

  const incidentMap = new Map(incidents.map((i) => [i.id, i]));
  const vehicleMap = new Map(dashboard.vehicles.map((v) => [v.id, v]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      {/* Page Header & Quick Actions */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Command Centre
            <SimulatedBadge label="SIMULATED OPERATIONS" />
          </h1>
          <p className="page-subtitle">
            Scenario: <strong>{simulation.name}</strong> · Simulated Clock:{' '}
            <strong>{new Date(simulation.simulatedTimeIso).toLocaleString()}</strong> (Tick #{simulation.tickCount} · {simulation.speedMultiplier}x)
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

      {/* Live Calculated KPI Grid (100% Backend Data) */}
      <section className="kpi-grid" aria-label="Operational KPIs">
        <KpiStatCard
          label="Total Incidents"
          value={kpis.totalIncidents}
          note={`${kpis.openIncidents} active · ${kpis.resolvedIncidents} resolved`}
          icon={<KpiIcon kind="incidents" />}
          tone="blue"
          onClick={() => onNavigate('incidents')}
        />
        <KpiStatCard
          label="Critical (P1)"
          value={kpis.criticalP1Count}
          note="Life-safety priority"
          icon={<KpiIcon kind="critical" />}
          tone={kpis.criticalP1Count > 0 ? 'red' : 'green'}
          onClick={() => onNavigate('incidents')}
        />
        <KpiStatCard
          label="Available Vehicles"
          value={`${kpis.availableVehiclesCount} / ${kpis.totalVehiclesCount}`}
          note="Fleet readiness"
          icon={<KpiIcon kind="vehicles" />}
          tone="blue"
          onClick={() => onNavigate('dispatch')}
        />
        <KpiStatCard
          label="Active Dispatches"
          value={kpis.activeDispatchesCount}
          note={kpis.avgEtaMin > 0 ? `Avg ETA ${kpis.avgEtaMin} min` : 'No active en-route units'}
          icon={<KpiIcon kind="dispatches" />}
          tone={kpis.activeDispatchesCount > 0 ? 'green' : 'neutral'}
          onClick={() => onNavigate('dispatch')}
        />
        <KpiStatCard
          label="Pending Approvals"
          value={kpis.pendingProposalsCount}
          note="Human gate required"
          icon={<KpiIcon kind="approvals" />}
          tone={kpis.pendingProposalsCount > 0 ? 'amber' : 'neutral'}
          onClick={() => onNavigate('dispatch')}
        />
        <KpiStatCard
          label="Population Served"
          value={analytics ? analytics.afterCurrent.populationServed.toLocaleString() : '0'}
          note={
            analytics
              ? `${analytics.afterCurrent.vulnerablePopulationServed.toLocaleString()} vulnerable reached`
              : 'Calculated from SQLite'
          }
          icon={<KpiIcon kind="population" />}
          tone="green"
          onClick={() => onNavigate('analytics')}
        />
        <KpiStatCard
          label="Shelter Occupancy"
          value={`${kpis.shelterOccupancyPct}%`}
          note={`${kpis.blockedRoadsCount} blocked corridor(s)`}
          icon={<KpiIcon kind="shelter" />}
          tone={kpis.shelterOccupancyPct >= 85 ? 'amber' : 'neutral'}
          onClick={() => onNavigate('shelters')}
        />
      </section>

      {/* Row 1: Critical Alerts + Dispatch Approval & Simulation Status */}
      <div className="grid-2">
        <SectionCard
          title="Critical Alerts"
          subtitle="Active P1 life-safety incidents and blocked transport corridors"
          headerRight={
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('incidents')}>
              Manage Incidents
            </button>
          }
        >
          {criticalIncidents.length === 0 && blockedRoads.length === 0 ? (
            <div className="empty-state">No active P1 critical alerts or blocked corridors.</div>
          ) : (
            <div className="alert-list">
              {criticalIncidents.map((inc) => (
                <div key={inc.id} className="alert-row critical">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <SeverityBadge severity={inc.severity} />
                      <strong>{inc.title}</strong>
                    </div>
                    <div className="alert-meta">
                      {inc.peopleAffected} affected ({inc.vulnerableAffected} vulnerable) · Priority{' '}
                      <strong>{inc.priorityScore.toFixed(1)}</strong>
                    </div>
                  </div>
                  <GenericStatusBadge value={inc.status} />
                </div>
              ))}
              {blockedRoads.map((r) => (
                <div key={r.id} className="alert-row warning">
                  <div>
                    <div>
                      <strong>Blocked Corridor:</strong> {r.name}
                    </div>
                    <div className="alert-meta">
                      {r.blockageReason ?? 'Impassable (Simulated)'}
                    </div>
                  </div>
                  <span className="badge badge-red">BLOCKED</span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Dispatch Approval & Simulation Status"
          subtitle="Human-in-the-loop dispatch queue and active scenario telemetry"
          headerRight={
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('dispatch')}>
              Open Dispatch Queue
            </button>
          }
        >
          <div className="summary-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
              <strong style={{ fontSize: '0.84rem' }}>Simulation State</strong>
              <GenericStatusBadge value={simulation.status} />
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Preset: <strong>{simulation.scenarioType.replace(/_/g, ' ')}</strong> · Speed:{' '}
              <strong>{simulation.speedMultiplier}x</strong> · Tick <strong>#{simulation.tickCount}</strong>
            </div>
          </div>

          {pendingProposals.length === 0 ? (
            <div className="empty-state">
              No proposals awaiting human approval. Run a 6-agent cycle or report an SOS incident to generate recommendations.
            </div>
          ) : (
            <div className="alert-list">
              {pendingProposals.slice(0, 3).map((prop) => {
                const inc = incidentMap.get(prop.incidentId);
                const veh = vehicleMap.get(prop.vehicleId);
                return (
                  <div key={prop.id} className="summary-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.83rem' }}>
                        {inc?.title ?? prop.incidentId}
                      </strong>
                      <span className="badge badge-amber">PENDING APPROVAL</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Unit: <strong>{veh?.callsign ?? prop.vehicleId}</strong> · ETA{' '}
                      <strong>{prop.etaMin} min</strong> · Risk {prop.routeRiskScore}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Row 2: Six-Agent Activity Summary + Recent Activity Timeline & Decisions */}
      <div className="grid-2">
        <SectionCard
          title="Six-Agent Activity Summary"
          subtitle="Live execution metrics across the 6 specialized coordination agents"
          headerRight={
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('agents')}>
              Open Control Room
            </button>
          }
        >
          <div className="agent-mini-grid">
            {SIX_AGENT_STAGES.map((stage) => {
              const count = recentDecisions.filter((d) => d.agentName === stage.name).length;
              return (
                <div key={stage.name} className="agent-mini-card">
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {stage.shortLabel}
                  </span>
                  <span style={{ fontSize: '0.73rem', color: count > 0 ? 'var(--blue)' : 'var(--text-muted)' }}>
                    {count} recent decision(s)
                  </span>
                </div>
              );
            })}
          </div>

          {latestActionPlan ? (
            <div className="summary-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.83rem' }}>Latest Coordination Action Plan</strong>
                <span className="badge badge-cyan">
                  {latestActionPlan.proposalsCreatedCount} staged · {latestActionPlan.conflictsDetectedCount} resolved
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--text-secondary)' }}>
                {latestActionPlan.summary}
              </p>
              {latestActionPlan.conflictsResolved.slice(0, 2).map((c, idx) => (
                <div key={`${c.resourceId}-${idx}`} style={{ fontSize: '0.76rem', color: 'var(--amber)' }}>
                  {c.resolution}
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              No orchestration cycle has run yet for this scenario. Click &ldquo;Run 6-Agent Cycle&rdquo; to evaluate incidents and stage dispatch proposals.
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Recent Activity & AI Decisions"
          subtitle="Chronological operational events and simulated agent rationale"
          headerRight={
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <SimulatedBadge label="SIMULATED DECISIONS" />
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('simulator')}>
                Full Logs
              </button>
            </div>
          }
        >
          {recentDecisions.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDecisions.slice(0, 4).map((d) => (
                    <tr key={d.id}>
                      <td>
                        <span className="badge badge-cyan">{d.agentName}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{d.decisionSummary}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                          {d.rationale}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {recentEvents.length === 0 ? (
            <div className="empty-state">No emergency events logged yet.</div>
          ) : (
            <div className="activity-list" style={{ maxHeight: '220px', overflowY: 'auto' }}>
              {recentEvents.slice(0, 8).map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      className={`badge ${
                        ev.level === 'critical'
                          ? 'badge-red'
                          : ev.level === 'warn'
                            ? 'badge-amber'
                            : 'badge-cyan'
                      }`}
                    >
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
        </SectionCard>
      </div>
    </div>
  );
}
