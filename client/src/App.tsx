import { useState } from 'react';
import { reliefClient } from './api/reliefClient';
import { NavRail, type PageId } from './components/NavRail';
import { SosModal } from './components/SosModal';
import { TopCommandBar } from './components/TopCommandBar';
import { useReliefMesh } from './hooks/useReliefMesh';
import { AgentControlRoomPage } from './pages/AgentControlRoomPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CommandCentrePage } from './pages/CommandCentrePage';
import { FleetDispatchPage } from './pages/FleetDispatchPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { InventorySheltersPage } from './pages/InventorySheltersPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { TacticalMapPage } from './pages/TacticalMapPage';

export function App() {
  const [activePage, setActivePage] = useState<PageId>('command');
  const [sosOpen, setSosOpen] = useState(false);

  const {
    simulations,
    activeSimulationId,
    selectSimulation,
    launchScenario,
    dashboard,
    analytics,
    actionPlans,
    allDecisions,
    allEvents,
    loading,
    busyAction,
    error,
    sseStatus,
    toasts,
    dismissToast,
    refreshAll,
    runAction,
  } = useReliefMesh();

  const simId = dashboard?.simulation.id ?? activeSimulationId;

  return (
    <div className="app-shell">
      <TopCommandBar
        simulations={simulations}
        activeSimulation={dashboard?.simulation ?? null}
        sseStatus={sseStatus}
        busyAction={busyAction}
        onSelectSimulation={selectSimulation}
        onOpenSos={() => setSosOpen(true)}
        onControl={(action) => {
          if (!simId) return;
          void runAction(
            `control-${action}`,
            () => reliefClient.controlSimulation(simId, { action }),
            action === 'step' ? 'Advanced simulation by +1 tick.' : undefined
          );
        }}
      />

      <div className="body-frame">
        <NavRail
          activePage={activePage}
          openIncidentsCount={dashboard?.kpis.openIncidents ?? 0}
          pendingProposalsCount={dashboard?.kpis.pendingProposalsCount ?? 0}
          onNavigate={setActivePage}
        />

        <main className="workspace-content">
          {error && (
            <div className="error-banner" role="alert">
              <span>Backend communication issue: {error}</span>
              <button type="button" className="btn btn-sm" onClick={() => void refreshAll(simId)}>
                Retry
              </button>
            </div>
          )}

          {loading && !dashboard && (
            <div className="card">
              <p style={{ margin: 0, color: 'var(--cyan)' }}>
                Connecting to ReliefMesh AI Operations Backend &amp; SQLite State...
              </p>
            </div>
          )}

          {dashboard && (
            <div key={dashboard.simulation.id} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {activePage === 'command' && (
                <CommandCentrePage
                  dashboard={dashboard}
                  analytics={analytics}
                  busyAction={busyAction}
                  onNavigate={setActivePage}
                  onRunCycle={() => {
                    void runAction(
                      'run-cycle',
                      () => reliefClient.runAgentCycle(dashboard.simulation.id),
                      'Six-agent coordination cycle completed.'
                    );
                  }}
                />
              )}

              {activePage === 'map' && <TacticalMapPage dashboard={dashboard} />}

              {activePage === 'incidents' && (
                <IncidentsPage
                  dashboard={dashboard}
                  busyAction={busyAction}
                  onCreateIncident={async (payload) => {
                    await runAction(
                      'create-incident',
                      () =>
                        reliefClient.createIncident({
                          simulationId: dashboard.simulation.id,
                          ...payload,
                        }),
                      'SOS incident logged and evaluated by 6 agents.'
                    );
                  }}
                  onUpdateIncident={async (id, status) => {
                    await runAction(
                      'update-incident',
                      () => reliefClient.updateIncident(id, { status }),
                      `Incident marked ${status}.`
                    );
                  }}
                />
              )}

              {activePage === 'dispatch' && (
                <FleetDispatchPage
                  dashboard={dashboard}
                  busyAction={busyAction}
                  onApproveProposal={async (proposalId) => {
                    await runAction(
                      'approve-proposal',
                      () => reliefClient.approveProposal(proposalId, 'human_dispatcher'),
                      'Human approval confirmed — dispatch launched.'
                    );
                  }}
                  onRejectProposal={async (proposalId, reason) => {
                    await runAction(
                      'reject-proposal',
                      () => reliefClient.rejectProposal(proposalId, reason, 'human_dispatcher'),
                      'Proposal rejected; agents re-evaluated alternatives.'
                    );
                  }}
                  onManualDispatch={async (payload) => {
                    await runAction(
                      'manual-dispatch',
                      () =>
                        reliefClient.createManualDispatch({
                          simulationId: dashboard.simulation.id,
                          ...payload,
                        }),
                      'Manual human dispatch validated and launched.'
                    );
                  }}
                />
              )}

              {activePage === 'shelters' && (
                <InventorySheltersPage
                  dashboard={dashboard}
                  busyAction={busyAction}
                  onAllocateSupplies={async (payload) => {
                    await runAction(
                      'allocate-supplies',
                      () =>
                        reliefClient.allocateSupplies({
                          simulationId: dashboard.simulation.id,
                          ...payload,
                        }),
                      'Relief supplies allocated from depot to shelter.'
                    );
                  }}
                  onUpdateShelter={async (shelterId, payload) => {
                    await runAction(
                      'update-shelter',
                      () => reliefClient.updateShelter(shelterId, payload),
                      'Shelter status updated.'
                    );
                  }}
                />
              )}

              {activePage === 'agents' && (
                <AgentControlRoomPage
                  dashboard={dashboard}
                  allDecisions={allDecisions}
                  actionPlans={actionPlans}
                  busyAction={busyAction}
                  onRunCycle={async () => {
                    await runAction(
                      'run-cycle',
                      () => reliefClient.runAgentCycle(dashboard.simulation.id),
                      'Six-agent coordination cycle completed.'
                    );
                  }}
                />
              )}

              {activePage === 'analytics' && <AnalyticsPage analytics={analytics} />}

              {activePage === 'simulator' && (
                <SimulatorPage
                  dashboard={dashboard}
                  allEvents={allEvents}
                  busyAction={busyAction}
                  onLaunchScenario={launchScenario}
                  onOpenSos={() => setSosOpen(true)}
                  onControl={async (action, speedMultiplier) => {
                    await runAction(
                      `control-${action}`,
                      () =>
                        reliefClient.controlSimulation(dashboard.simulation.id, {
                          action,
                          speedMultiplier,
                        }),
                      action === 'reset' ? 'Scenario reset to baseline.' : undefined
                    );
                  }}
                  onOverrideWeather={async (payload) => {
                    await runAction(
                      'weather-override',
                      () =>
                        reliefClient.overrideWeather({
                          simulationId: dashboard.simulation.id,
                          ...payload,
                        }),
                      'Simulated weather override applied and agents re-evaluated.'
                    );
                  }}
                  onUpdateRoad={async (roadId, condition) => {
                    await runAction(
                      'update-road',
                      () => reliefClient.updateRoad(roadId, { condition }),
                      `Road condition updated to ${condition}; routes re-evaluated.`
                    );
                  }}
                  onStressTest={async (count) => {
                    await runAction(
                      'stress-test',
                      () => reliefClient.runStressTest(dashboard.simulation.id, count),
                      `Injected ${count} simulated stress-test incident(s).`
                    );
                  }}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {dashboard && (
        <SosModal
          key={`sos-${dashboard.simulation.id}`}
          open={sosOpen}
          sectors={dashboard.sectors}
          busy={busyAction !== null}
          onClose={() => setSosOpen(false)}
          onSubmit={async (payload) => {
            await runAction(
              'create-incident',
              () =>
                reliefClient.createIncident({
                  simulationId: dashboard.simulation.id,
                  ...payload,
                }),
              'SOS incident created and evaluated by 6 agents.'
            );
          }}
        />
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.text}</span>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
