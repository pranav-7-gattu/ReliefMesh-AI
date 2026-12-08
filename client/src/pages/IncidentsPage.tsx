import { useState } from 'react';
import type {
  DashboardSnapshotResponse,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
} from '@reliefmesh/shared';
import { GenericStatusBadge, SeverityBadge, SimulatedBadge } from '../components/StatusBadges';

interface IncidentsPageProps {
  dashboard: DashboardSnapshotResponse;
  busyAction: string | null;
  onCreateIncident: (payload: {
    sectorId: string;
    title: string;
    description: string;
    category: IncidentCategory;
    severity: IncidentSeverity;
    peopleAffected: number;
    vulnerableAffected: number;
    casualtiesEst: number;
  }) => Promise<void>;
  onUpdateIncident: (id: string, status: IncidentStatus) => Promise<void>;
}

function formatWaitTime(createdAt: string, simTimeIso: string): string {
  const cMs = Date.parse(createdAt.includes('T') ? createdAt : `${createdAt.replace(' ', 'T')}Z`);
  const sMs = Date.parse(simTimeIso);
  if (!Number.isFinite(cMs) || !Number.isFinite(sMs)) return '0m';
  const mins = Math.max(0, Math.round((sMs - cMs) / 60000));
  return `${mins}m`;
}

export function IncidentsPage({
  dashboard,
  busyAction,
  onCreateIncident,
  onUpdateIncident,
}: IncidentsPageProps) {
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>(dashboard.incidents[0]?.id ?? '');

  // Inline SOS intake form state
  const [sectorId, setSectorId] = useState(dashboard.sectors[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('rescue');
  const [severity, setSeverity] = useState<IncidentSeverity>('P1');
  const [peopleAffected, setPeopleAffected] = useState(30);
  const [vulnerableAffected, setVulnerableAffected] = useState(12);
  const [casualtiesEst, setCasualtiesEst] = useState(1);

  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));

  const filtered = dashboard.incidents
    .filter((i) => (severityFilter === 'ALL' ? true : i.severity === severityFilter))
    .filter((i) => (statusFilter === 'ALL' ? true : i.status === statusFilter))
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const selected: IncidentRecord | null =
    dashboard.incidents.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  const canCreate =
    (sectorId || dashboard.sectors[0]?.id) &&
    title.trim().length >= 3 &&
    description.trim().length >= 3 &&
    vulnerableAffected <= peopleAffected;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!canCreate) return;
    await onCreateIncident({
      sectorId: sectorId || dashboard.sectors[0]!.id,
      title: title.trim(),
      description: description.trim(),
      category,
      severity,
      peopleAffected,
      vulnerableAffected,
      casualtiesEst,
    });
    setTitle('');
    setDescription('');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Incident Management
            <SimulatedBadge />
          </h1>
          <p className="page-subtitle">
            Priority &amp; Fairness ranked queue with transparent weighted score breakdown and live SOS intake.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <select
            aria-label="Filter by severity"
            className="select select-inline"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="ALL">All Severities</option>
            <option value="P1">P1 Critical</option>
            <option value="P2">P2 High</option>
            <option value="P3">P3 Moderate</option>
            <option value="P4">P4 Low</option>
          </select>
          <select
            aria-label="Filter by status"
            className="select select-inline"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses</option>
            <option value="open">Open</option>
            <option value="triaged">Triaged</option>
            <option value="proposed">Proposed</option>
            <option value="dispatched">Dispatched</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
      </div>

      {/* Ranked Table + Details Panel */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Ranked Incident Queue ({filtered.length})</h2>
          </div>
          {filtered.length === 0 ? (
            <div className="empty-state">No incidents match the selected filters.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sev</th>
                    <th>Incident</th>
                    <th>Score</th>
                    <th>Affected / Vuln</th>
                    <th>Wait</th>
                    <th>Sector</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((inc) => {
                    const sec = sectorMap.get(inc.sectorId);
                    return (
                      <tr
                        key={inc.id}
                        className={`clickable ${selected?.id === inc.id ? 'selected' : ''}`}
                        onClick={() => setSelectedId(inc.id)}
                      >
                        <td><SeverityBadge severity={inc.severity} /></td>
                        <td>
                          <strong>{inc.title}</strong>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                            {inc.category.toUpperCase()}
                          </div>
                        </td>
                        <td>
                          <strong style={{ color: 'var(--cyan)' }}>
                            {inc.priorityScore.toFixed(1)}
                          </strong>
                        </td>
                        <td>{inc.peopleAffected} / {inc.vulnerableAffected}</td>
                        <td>{formatWaitTime(inc.createdAt, dashboard.simulation.simulatedTimeIso)}</td>
                        <td>{sec ? `${sec.code} (${sec.hazardLevel})` : inc.sectorId}</td>
                        <td><GenericStatusBadge value={inc.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Incident Details &amp; Priority Breakdown</h2>
          </div>
          {!selected ? (
            <div className="empty-state">Select an incident from the table to inspect details.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <SeverityBadge severity={selected.severity} />
                  <strong>{selected.title}</strong>
                </div>
                <GenericStatusBadge value={selected.status} />
              </div>

              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{selected.description}</p>

              <div style={{ fontSize: '0.82rem' }}>
                Sector: <strong>{sectorMap.get(selected.sectorId)?.name ?? selected.sectorId}</strong> ·
                Affected: <strong>{selected.peopleAffected}</strong> · Vulnerable:{' '}
                <strong>{selected.vulnerableAffected}</strong> · Casualties: <strong>{selected.casualtiesEst}</strong>
              </div>

              {selected.priorityBreakdown ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', background: 'var(--bg-panel)', padding: '0.75rem', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                    <strong>Weighted Priority Formula Breakdown</strong>
                    <strong style={{ color: 'var(--cyan)' }}>{selected.priorityBreakdown.totalScore} / 100</strong>
                  </div>
                  {[
                    { label: `Severity (${Math.round(selected.priorityBreakdown.weights.severity * 100)}%)`, val: selected.priorityBreakdown.severityScore, color: 'var(--red)' },
                    { label: `Affected Population (${Math.round(selected.priorityBreakdown.weights.population * 100)}%)`, val: selected.priorityBreakdown.populationScore, color: 'var(--cyan)' },
                    { label: `Vulnerable Pop (${Math.round(selected.priorityBreakdown.weights.vulnerable * 100)}%)`, val: selected.priorityBreakdown.vulnerableScore, color: 'var(--orange)' },
                    { label: `Wait / Fairness (${Math.round(selected.priorityBreakdown.weights.waitTime * 100)}%)`, val: selected.priorityBreakdown.waitTimeScore, color: 'var(--amber)' },
                    { label: `Resource Fit (${Math.round(selected.priorityBreakdown.weights.resourceFit * 100)}%)`, val: selected.priorityBreakdown.resourceFitScore, color: 'var(--green)' },
                  ].map((item) => (
                    <div key={item.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        <span>{item.label}</span>
                        <span>{item.val}</span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${Math.min(100, item.val)}%`, background: item.color }} />
                      </div>
                    </div>
                  ))}
                  {selected.priorityBreakdown.fairnessBoostApplied && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--amber)' }}>
                      Anti-starvation community fairness boost applied for smaller/remote sector.
                    </div>
                  )}
                </div>
              ) : (
                <div className="empty-state">Run an orchestration cycle to compute the priority score breakdown.</div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {selected.status !== 'resolved' && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void onUpdateIncident(selected.id, 'resolved')}
                  >
                    Mark Resolved
                  </button>
                )}
                {selected.status === 'resolved' && (
                  <button
                    type="button"
                    className="btn btn-warn btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void onUpdateIncident(selected.id, 'open')}
                  >
                    Reopen Incident
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Create Emergency / SOS Form */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Create New Emergency / SOS Report</h2>
          <SimulatedBadge label="TRIGGERS 6-AGENT PIPELINE" />
        </div>
        <form onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="grid-3">
            <label className="field">
              <span className="field-label">Sector</span>
              <select className="select" value={sectorId} onChange={(e) => setSectorId(e.target.value)}>
                {dashboard.sectors.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Category</span>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value as IncidentCategory)}>
                <option value="rescue">Rescue</option>
                <option value="medical">Medical</option>
                <option value="fire">Fire</option>
                <option value="flood">Flood</option>
                <option value="utility">Utility</option>
                <option value="supply">Supply</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Severity</span>
              <select className="select" value={severity} onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}>
                <option value="P1">P1 Critical</option>
                <option value="P2">P2 High</option>
                <option value="P3">P3 Moderate</option>
                <option value="P4">P4 Low</option>
              </select>
            </label>
          </div>

          <div className="grid-3">
            <label className="field">
              <span className="field-label">People Affected</span>
              <input type="number" min={1} className="input" value={peopleAffected} onChange={(e) => setPeopleAffected(Number(e.target.value))} />
            </label>
            <label className="field">
              <span className="field-label">Vulnerable Population</span>
              <input type="number" min={0} max={peopleAffected} className="input" value={vulnerableAffected} onChange={(e) => setVulnerableAffected(Number(e.target.value))} />
            </label>
            <label className="field">
              <span className="field-label">Estimated Casualties</span>
              <input type="number" min={0} className="input" value={casualtiesEst} onChange={(e) => setCasualtiesEst(Number(e.target.value))} />
            </label>
          </div>

          <div className="grid-2">
            <label className="field">
              <span className="field-label">Incident Title</span>
              <input type="text" className="input" placeholder="Short emergency headline" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </label>
            <label className="field">
              <span className="field-label">Description</span>
              <input type="text" className="input" placeholder="Situation details, hazards, and access notes" value={description} onChange={(e) => setDescription(e.target.value)} required />
            </label>
          </div>

          {vulnerableAffected > peopleAffected && (
            <div style={{ color: 'var(--red)', fontSize: '0.78rem' }}>
              Vulnerable population cannot exceed total people affected.
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-danger" disabled={busyAction !== null || !canCreate}>
              {busyAction === 'create-incident' ? 'Submitting...' : 'Create SOS Incident'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
