import { useState } from 'react';
import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  AgentName,
  DashboardSnapshotResponse,
} from '@reliefmesh/shared';
import { SimulatedBadge } from '../components/StatusBadges';

const SIX_AGENTS: Array<{
  name: AgentName;
  title: string;
  stage: number;
  role: string;
}> = [
  {
    name: 'PriorityAgent',
    title: 'Priority & Fairness Agent',
    stage: 1,
    role: 'Weighted scoring across severity, affected/vulnerable population, wait-time ramp, and resource fit.',
  },
  {
    name: 'HazardAgent',
    title: 'Weather & Hazard Agent',
    stage: 2,
    role: 'Processes simulated wind, rainfall, flood depth, and visibility to update sector & road risk.',
  },
  {
    name: 'RoutingAgent',
    title: 'Risk-Aware Routing Agent',
    stage: 3,
    role: 'Dijkstra shortest-safe-path excluding blocked roads, with boat/drone/ground capability models.',
  },
  {
    name: 'DispatchAgent',
    title: 'Resource & Dispatch Agent',
    stage: 4,
    role: 'Matches category, fuel, capacity, and depot stock into pending_approval proposals.',
  },
  {
    name: 'ShelterAgent',
    title: 'Shelter & Evacuation Agent',
    stage: 5,
    role: 'Monitors capacity, medical beds, power/water reserves, and flags overflow alternatives.',
  },
  {
    name: 'CoordinationAgent',
    title: 'Coordination & Conflict Agent',
    stage: 6,
    role: 'Resolves competing resource claims, expires stale proposals, and produces 1 consistent Action Plan.',
  },
];

interface AgentControlRoomPageProps {
  dashboard: DashboardSnapshotResponse;
  allDecisions: AgentDecisionRecord[];
  actionPlans: ActionPlanRecord[];
  busyAction: string | null;
  onRunCycle: () => Promise<void>;
}

export function AgentControlRoomPage({
  dashboard,
  allDecisions,
  actionPlans,
  busyAction,
  onRunCycle,
}: AgentControlRoomPageProps) {
  const [agentFilter, setAgentFilter] = useState<string>('ALL');

  const incidentMap = new Map(dashboard.incidents.map((i) => [i.id, i]));
  const vehicleMap = new Map(dashboard.vehicles.map((v) => [v.id, v]));

  const filteredDecisions =
    agentFilter === 'ALL'
      ? allDecisions
      : allDecisions.filter((d) => d.agentName === agentFilter);

  const latestPlan = actionPlans[0] ?? dashboard.latestActionPlan;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            AI Agent Control Room
            <SimulatedBadge label="DETERMINISTIC 6-AGENT PIPELINE (SIMULATED)" />
          </h1>
          <p className="page-subtitle">
            Sequential multi-agent orchestration pipeline, conflict-resolution audit, and explainable decision history.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busyAction !== null}
          onClick={() => void onRunCycle()}
        >
          {busyAction === 'run-cycle' ? 'Executing Pipeline...' : 'Run Orchestration Cycle'}
        </button>
      </div>

      {/* Sequential 6-Stage Pipeline Visualization */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Sequential Execution Pipeline (Stage 1 → Stage 6)</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            Actual persisted agent records from SQLite (not decorative placeholders)
          </span>
        </div>

        <div className="pipeline-strip">
          {SIX_AGENTS.map((agent) => {
            const agentDecisions = allDecisions.filter((d) => d.agentName === agent.name);
            const latest = agentDecisions[0] ?? null;
            const targetName =
              latest?.targetType === 'incident'
                ? incidentMap.get(latest.targetId)?.title ?? latest.targetId
                : latest?.targetType === 'vehicle'
                  ? vehicleMap.get(latest.targetId)?.callsign ?? latest.targetId
                  : latest?.targetId ?? '—';

            return (
              <div
                key={agent.name}
                className={`agent-node ${latest ? 'active' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge badge-cyan">Stage {agent.stage}</span>
                  <span className={`badge ${latest ? 'badge-green' : 'badge-muted'}`}>
                    {busyAction === 'run-cycle' ? 'RUNNING' : latest ? 'READY' : 'IDLE'}
                  </span>
                </div>
                <strong style={{ fontSize: '0.86rem' }}>{agent.title}</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{agent.role}</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 'auto' }}>
                  Decisions logged: <strong>{agentDecisions.length}</strong>
                  <br />
                  Last run: {latest ? new Date(latest.createdAt).toLocaleTimeString() : 'Not run yet'}
                  <br />
                  Target: <strong>{targetName}</strong>
                </div>
                {latest && (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      padding: '0.4rem',
                      background: 'var(--bg-surface)',
                      borderRadius: '5px',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div>{latest.decisionSummary}</div>
                    <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                      {latest.rationale}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Conflict Resolution Inspector + Action Plans */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Conflict-Resolution Inspector</h2>
          </div>
          {!latestPlan || latestPlan.conflictsResolved.length === 0 ? (
            <div className="empty-state">
              {latestPlan
                ? 'Latest coordination cycle resolved with zero competing vehicle, supply, route, or shelter conflicts.'
                : 'No action plans executed yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {latestPlan.conflictsResolved.map((c, idx) => (
                <div
                  key={`${c.resourceId}-${idx}`}
                  style={{
                    padding: '0.6rem 0.75rem',
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--amber-dim)',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                  }}
                >
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginBottom: '0.2rem' }}>
                    <span className="badge badge-amber">{c.conflictType.replace(/_/g, ' ').toUpperCase()}</span>
                    <strong>Resource: {c.resourceId}</strong>
                  </div>
                  <div>{c.resolution}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Coordinated Action Plans ({actionPlans.length})</h2>
          </div>
          {actionPlans.length === 0 ? (
            <div className="empty-state">Click &ldquo;Run Orchestration Cycle&rdquo; to generate a coordinated Action Plan.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '280px', overflowY: 'auto' }}>
              {actionPlans.map((plan) => (
                <div
                  key={plan.id}
                  style={{
                    padding: '0.6rem 0.75rem',
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.73rem' }}>
                    <span>Cycle {plan.cycleId}</span>
                    <span>{new Date(plan.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <div style={{ marginTop: '0.2rem' }}>{plan.summary}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Filterable Decision History */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Agent Decision History ({filteredDecisions.length})</h2>
          <select
            aria-label="Filter decisions by agent"
            className="select select-inline"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
          >
            <option value="ALL">All 6 Agents</option>
            {SIX_AGENTS.map((a) => (
              <option key={a.name} value={a.name}>{a.title}</option>
            ))}
          </select>
        </div>

        {filteredDecisions.length === 0 ? (
          <div className="empty-state">No decisions recorded for the selected agent filter.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Agent</th>
                  <th>Target</th>
                  <th>Decision &amp; Explanation</th>
                  <th>Conf</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {filteredDecisions.slice(0, 40).map((d) => (
                  <tr key={d.id}>
                    <td>#{d.stageOrder}</td>
                    <td><span className="badge badge-cyan">{d.agentName}</span></td>
                    <td>{d.targetType}: {d.targetId}</td>
                    <td>
                      <strong>{d.decisionSummary}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{d.rationale}</div>
                    </td>
                    <td>{Math.round(d.confidence * 100)}%</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(d.createdAt).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
