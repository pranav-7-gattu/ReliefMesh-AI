import { useState } from 'react';
import type { DashboardSnapshotResponse, DispatchProposalRecord } from '@reliefmesh/shared';
import { ConfirmModal } from '../components/ConfirmModal';
import { GenericStatusBadge, SeverityBadge, SimulatedBadge } from '../components/StatusBadges';

interface FleetDispatchPageProps {
  dashboard: DashboardSnapshotResponse;
  busyAction: string | null;
  onApproveProposal: (proposalId: string) => Promise<void>;
  onRejectProposal: (proposalId: string, reason: string) => Promise<void>;
  onManualDispatch: (payload: {
    incidentId: string;
    vehicleId: string;
    shelterId: string | null;
  }) => Promise<void>;
}

export function FleetDispatchPage({
  dashboard,
  busyAction,
  onApproveProposal,
  onRejectProposal,
  onManualDispatch,
}: FleetDispatchPageProps) {
  const [confirmState, setConfirmState] = useState<{
    mode: 'approve' | 'reject';
    proposal: DispatchProposalRecord;
  } | null>(null);

  const [manIncidentId, setManIncidentId] = useState('');
  const [manVehicleId, setManVehicleId] = useState('');
  const [manShelterId, setManShelterId] = useState('');

  const incidentMap = new Map(dashboard.incidents.map((i) => [i.id, i]));
  const vehicleMap = new Map(dashboard.vehicles.map((v) => [v.id, v]));
  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));
  const shelterMap = new Map(dashboard.shelters.map((s) => [s.id, s]));

  const pendingProposals = dashboard.proposals.filter((p) => p.status === 'pending_approval');
  const openIncidents = dashboard.incidents.filter(
    (i) => i.status !== 'resolved' && i.status !== 'dispatched' && i.status !== 'in_progress'
  );
  const availableVehicles = dashboard.vehicles.filter((v) => v.status === 'available');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Fleet &amp; Dispatch
            <SimulatedBadge label="HUMAN APPROVAL GATE ACTIVE" />
          </h1>
          <p className="page-subtitle">
            Review AI-recommended dispatch proposals, inspect route safety &amp; reasoning, and approve or reject live dispatches.
          </p>
        </div>
      </div>

      {/* Pending Dispatch Proposals — Human Approval Queue */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Pending AI Dispatch Proposals ({pendingProposals.length})</h2>
          <span className="badge badge-amber">Awaiting Human Dispatcher Sign-Off</span>
        </div>

        {pendingProposals.length === 0 ? (
          <div className="empty-state">
            No pending dispatch proposals. Run an orchestration cycle or submit a new SOS incident to generate recommendations.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {pendingProposals.map((prop) => {
              const inc = incidentMap.get(prop.incidentId);
              const veh = vehicleMap.get(prop.vehicleId);
              const shl = prop.shelterId ? shelterMap.get(prop.shelterId) : null;
              const agentNote = dashboard.recentDecisions.find(
                (d) =>
                  d.cycleId === prop.cycleId &&
                  d.agentName === 'DispatchAgent' &&
                  d.targetId === prop.incidentId
              );

              return (
                <div
                  key={prop.id}
                  style={{
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '8px',
                    padding: '0.9rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      {inc && <SeverityBadge severity={inc.severity} />}
                      <strong>{inc?.title ?? prop.incidentId}</strong>
                      <span className="badge badge-cyan">
                        Recommended: {veh?.callsign ?? prop.vehicleId} ({veh?.unitType.replace('_', ' ')})
                      </span>
                      <span className="badge badge-muted">ETA {prop.etaMin} min</span>
                      <span className="badge badge-muted">Risk {prop.routeRiskScore}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.45rem' }}>
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={busyAction !== null}
                        onClick={() => setConfirmState({ mode: 'approve', proposal: prop })}
                      >
                        Approve Dispatch
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyAction !== null}
                        onClick={() => setConfirmState({ mode: 'reject', proposal: prop })}
                      >
                        Reject Proposal
                      </button>
                    </div>
                  </div>

                  <div className="grid-2" style={{ fontSize: '0.8rem' }}>
                    <div>
                      <div style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Proposed Route &amp; Safety Explanation</div>
                      <div>
                        {prop.selectedRoute.steps.length > 0
                          ? prop.selectedRoute.steps.map((s) => s.roadName).join(' → ')
                          : 'On-sector immediate staging'}{' '}
                        ({prop.selectedRoute.mode})
                      </div>
                      <div style={{ color: 'var(--cyan)', marginTop: '0.25rem' }}>{prop.safetyExplanation}</div>
                    </div>

                    <div>
                      <div style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Assigned Supplies &amp; Destination Shelter</div>
                      <div>
                        {prop.supplyAllocation
                          ? `${prop.supplyAllocation.depotName}: Food ${prop.supplyAllocation.foodUnits}, Water ${prop.supplyAllocation.waterUnits}, MedKits ${prop.supplyAllocation.medicalKits}, Gen ${prop.supplyAllocation.generatorUnits}`
                          : 'No consumable depot transfer required'}
                      </div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                        Receiving Shelter: <strong>{shl ? shl.name : 'None required'}</strong>
                      </div>
                      {agentNote && (
                        <div style={{ color: 'var(--text-muted)', marginTop: '0.25rem', fontSize: '0.76rem' }}>
                          AI Reasoning: {agentNote.rationale}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Dispatches + Fleet Roster */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Vehicle Fleet ({dashboard.vehicles.length})</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Callsign</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Fuel</th>
                  <th>Cap</th>
                  <th>Status</th>
                  <th>Assigned</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.vehicles.map((v) => (
                  <tr key={v.id}>
                    <td><strong>{v.callsign}</strong></td>
                    <td>{v.unitType.replace('_', ' ')}</td>
                    <td>{sectorMap.get(v.currentSectorId)?.code ?? v.currentSectorId}</td>
                    <td>{v.fuelPct}%</td>
                    <td>{v.capacity}</td>
                    <td><GenericStatusBadge value={v.status} /></td>
                    <td>{v.assignedIncidentId ? incidentMap.get(v.assignedIncidentId)?.title ?? v.assignedIncidentId : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Active &amp; Recent Dispatches ({dashboard.dispatches.length})</h2>
          </div>
          {dashboard.dispatches.length === 0 ? (
            <div className="empty-state">No dispatches executed yet. Approve a pending proposal to launch a unit.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Unit</th>
                    <th>Incident</th>
                    <th>ETA</th>
                    <th>Approved By</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.dispatches.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{vehicleMap.get(d.vehicleId)?.callsign ?? d.vehicleId}</strong></td>
                      <td>{incidentMap.get(d.incidentId)?.title ?? d.incidentId}</td>
                      <td>{d.etaMin} min</td>
                      <td>{d.approvedBy}</td>
                      <td><GenericStatusBadge value={d.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Human Manual Dispatch Override */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const incId = manIncidentId || openIncidents[0]?.id;
              const vehId = manVehicleId || availableVehicles[0]?.id;
              if (!incId || !vehId) return;
              void onManualDispatch({
                incidentId: incId,
                vehicleId: vehId,
                shelterId: manShelterId || null,
              });
            }}
            style={{
              marginTop: '0.5rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <strong style={{ fontSize: '0.84rem' }}>Manual Human Dispatch Override</strong>
            <div className="grid-3">
              <select
                aria-label="Manual dispatch incident"
                className="select"
                value={manIncidentId || openIncidents[0]?.id || ''}
                onChange={(e) => setManIncidentId(e.target.value)}
              >
                {openIncidents.length === 0 && <option value="">No open incidents</option>}
                {openIncidents.map((i) => (
                  <option key={i.id} value={i.id}>{i.severity} — {i.title}</option>
                ))}
              </select>
              <select
                aria-label="Manual dispatch vehicle"
                className="select"
                value={manVehicleId || availableVehicles[0]?.id || ''}
                onChange={(e) => setManVehicleId(e.target.value)}
              >
                {availableVehicles.length === 0 && <option value="">No available vehicles</option>}
                {availableVehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.callsign} ({v.unitType})</option>
                ))}
              </select>
              <select
                aria-label="Manual dispatch shelter"
                className="select"
                value={manShelterId}
                onChange={(e) => setManShelterId(e.target.value)}
              >
                <option value="">No shelter transfer</option>
                {dashboard.shelters
                  .filter((s) => s.status !== 'full' && s.status !== 'offline')
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
              </select>
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busyAction !== null || openIncidents.length === 0 || availableVehicles.length === 0}
            >
              Execute Validated Manual Dispatch
            </button>
          </form>
        </section>
      </div>

      <ConfirmModal
        open={confirmState !== null}
        title={
          confirmState?.mode === 'approve'
            ? 'Confirm Dispatch Approval'
            : 'Confirm Proposal Rejection'
        }
        description={
          confirmState?.mode === 'approve'
            ? `Approve dispatching ${vehicleMap.get(confirmState.proposal.vehicleId)?.callsign ?? confirmState.proposal.vehicleId} to "${incidentMap.get(confirmState.proposal.incidentId)?.title ?? confirmState.proposal.incidentId}"? Live vehicle status, depot stock, shelter capacity, and non-blocked road safety will be revalidated.`
            : `Reject this AI dispatch proposal for "${incidentMap.get(confirmState?.proposal.incidentId ?? '')?.title ?? ''}"? The six-agent pipeline will recalculate an alternative proposal.`
        }
        confirmLabel={confirmState?.mode === 'approve' ? 'Confirm & Dispatch' : 'Confirm Rejection'}
        confirmKind={confirmState?.mode === 'approve' ? 'success' : 'danger'}
        requireReason={confirmState?.mode === 'reject'}
        busy={busyAction !== null}
        onCancel={() => setConfirmState(null)}
        onConfirm={(reason) => {
          if (!confirmState) return;
          const { mode, proposal } = confirmState;
          setConfirmState(null);
          if (mode === 'approve') {
            void onApproveProposal(proposal.id);
          } else {
            void onRejectProposal(proposal.id, reason ?? 'Rejected by dispatcher');
          }
        }}
      />
    </div>
  );
}
