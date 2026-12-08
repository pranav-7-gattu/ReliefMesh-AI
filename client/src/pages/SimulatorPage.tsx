import { useState } from 'react';
import type {
  DashboardSnapshotResponse,
  EventLogRecord,
  RoadCondition,
  ScenarioType,
} from '@reliefmesh/shared';
import { ConfirmModal } from '../components/ConfirmModal';
import { GenericStatusBadge, RoadConditionBadge, SimulatedBadge } from '../components/StatusBadges';

interface SimulatorPageProps {
  dashboard: DashboardSnapshotResponse;
  allEvents: EventLogRecord[];
  busyAction: string | null;
  onLaunchScenario: (scenarioType: ScenarioType, name?: string) => Promise<void>;
  onControl: (
    action: 'start' | 'pause' | 'resume' | 'step' | 'reset' | 'set_speed',
    speedMultiplier?: 1 | 2 | 5
  ) => Promise<void>;
  onOverrideWeather: (payload: {
    sectorId: string;
    condition: string;
    windKph: number;
    rainfallMmHr: number;
    floodDepthM: number;
    visibilityKm: number;
  }) => Promise<void>;
  onUpdateRoad: (roadId: string, condition: RoadCondition) => Promise<void>;
  onStressTest: (count: number) => Promise<void>;
  onOpenSos: () => void;
}

export function SimulatorPage({
  dashboard,
  allEvents,
  busyAction,
  onLaunchScenario,
  onControl,
  onOverrideWeather,
  onUpdateRoad,
  onStressTest,
  onOpenSos,
}: SimulatorPageProps) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [wxSectorId, setWxSectorId] = useState(dashboard.sectors[0]?.id ?? '');
  const [wxCondition, setWxCondition] = useState('Severe Storm Cell');
  const [wxWind, setWxWind] = useState(110);
  const [wxRain, setWxRain] = useState(72);
  const [wxFlood, setWxFlood] = useState(1.25);
  const [wxVisibility, setWxVisibility] = useState(1.5);
  const [stressCount, setStressCount] = useState(2);

  const { simulation } = dashboard;
  const simTime = new Date(simulation.simulatedTimeIso).toLocaleString();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Disaster Simulator
            <SimulatedBadge label="SIMULATED SCENARIO ENGINE" />
          </h1>
          <p className="page-subtitle">
            Switch disaster scenarios, control simulation clock &amp; speed, inject weather/road hazards, and trigger stress waves.
          </p>
        </div>
        <button type="button" className="btn btn-danger" onClick={onOpenSos}>
          + Create SOS Incident
        </button>
      </div>

      {/* Scenario Launcher + Clock Controls */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Scenario Presets (Creates Isolated Simulated Run)</h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              className={`btn ${simulation.scenarioType === 'coastal_cyclone' ? 'btn-primary' : ''}`}
              disabled={busyAction !== null}
              onClick={() => void onLaunchScenario('coastal_cyclone')}
            >
              Coastal Cyclone
            </button>
            <button
              type="button"
              className={`btn ${simulation.scenarioType === 'urban_earthquake' ? 'btn-primary' : ''}`}
              disabled={busyAction !== null}
              onClick={() => void onLaunchScenario('urban_earthquake')}
            >
              Metro Earthquake &amp; Grid Outage
            </button>
            <button
              type="button"
              className={`btn ${simulation.scenarioType === 'flash_flood_valley' ? 'btn-primary' : ''}`}
              disabled={busyAction !== null}
              onClick={() => void onLaunchScenario('flash_flood_valley')}
            >
              Flash Flood Valley
            </button>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Active Run: <strong>{simulation.name}</strong> ({simulation.scenarioType})
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Simulation Clock &amp; Speed</h2>
            <GenericStatusBadge value={simulation.status} />
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.86rem' }}>
            <div>Tick Counter: <strong>#{simulation.tickCount}</strong></div>
            <div>Simulated Time: <strong style={{ color: 'var(--cyan)' }}>{simTime}</strong></div>
            <div>Speed: <strong>{simulation.speedMultiplier}x</strong></div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <button type="button" className="btn btn-success btn-sm" disabled={busyAction !== null || simulation.status === 'running'} onClick={() => void onControl('start')}>
              Start
            </button>
            <button type="button" className="btn btn-warn btn-sm" disabled={busyAction !== null || simulation.status !== 'running'} onClick={() => void onControl('pause')}>
              Pause
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busyAction !== null || simulation.status !== 'paused'} onClick={() => void onControl('resume')}>
              Resume
            </button>
            <button type="button" className="btn btn-sm" disabled={busyAction !== null} onClick={() => void onControl('step')}>
              Step Forward (+1)
            </button>
            <button type="button" className="btn btn-danger btn-sm" disabled={busyAction !== null} onClick={() => setConfirmResetOpen(true)}>
              Reset Scenario
            </button>

            <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.3rem' }}>
              {([1, 2, 5] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`btn btn-sm ${simulation.speedMultiplier === spd ? 'btn-primary' : ''}`}
                  disabled={busyAction !== null}
                  onClick={() => void onControl('set_speed', spd)}
                >
                  {spd}x
                </button>
              ))}
            </span>
          </div>
        </section>
      </div>

      {/* Weather Override + Stress Test */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Simulated Weather Override</h2>
            <SimulatedBadge label="SIMULATED WEATHER" />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const sec = wxSectorId || dashboard.sectors[0]?.id;
              if (!sec) return;
              void onOverrideWeather({
                sectorId: sec,
                condition: wxCondition,
                windKph: wxWind,
                rainfallMmHr: wxRain,
                floodDepthM: wxFlood,
                visibilityKm: wxVisibility,
              });
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
          >
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Target Sector</span>
                <select className="select" value={wxSectorId || dashboard.sectors[0]?.id || ''} onChange={(e) => setWxSectorId(e.target.value)}>
                  {dashboard.sectors.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Condition Label</span>
                <input className="input" value={wxCondition} onChange={(e) => setWxCondition(e.target.value)} required />
              </label>
            </div>
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Wind (km/h)</span>
                <input type="number" min={0} max={300} className="input" value={wxWind} onChange={(e) => setWxWind(Number(e.target.value))} />
              </label>
              <label className="field">
                <span className="field-label">Rainfall (mm/hr)</span>
                <input type="number" min={0} max={300} className="input" value={wxRain} onChange={(e) => setWxRain(Number(e.target.value))} />
              </label>
            </div>
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Flood Depth (m)</span>
                <input type="number" step="0.1" min={0} max={10} className="input" value={wxFlood} onChange={(e) => setWxFlood(Number(e.target.value))} />
              </label>
              <label className="field">
                <span className="field-label">Visibility (km)</span>
                <input type="number" step="0.1" min={0} max={20} className="input" value={wxVisibility} onChange={(e) => setWxVisibility(Number(e.target.value))} />
              </label>
            </div>
            <button type="submit" className="btn btn-warn" disabled={busyAction !== null}>
              Apply Weather Override &amp; Re-Evaluate Agents
            </button>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Road Condition Overrides &amp; Stress Test</h2>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', paddingBottom: '0.6rem', borderBottom: '1px solid var(--border-subtle)' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Incident Wave Size:
              <input
                type="number"
                min={1}
                max={6}
                className="input"
                style={{ width: '72px', marginLeft: '0.45rem', display: 'inline-block' }}
                value={stressCount}
                onChange={(e) => setStressCount(Math.min(6, Math.max(1, Number(e.target.value) || 1)))}
              />
            </label>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busyAction !== null}
              onClick={() => void onStressTest(stressCount)}
            >
              Inject Stress-Test Wave
            </button>
          </div>

          <div className="table-wrap" style={{ maxHeight: '220px', overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Road</th>
                  <th>Condition</th>
                  <th>Set Override</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.roads.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td><RoadConditionBadge condition={r.condition} /></td>
                    <td>
                      <select
                        aria-label={`Override condition for ${r.name}`}
                        className="select"
                        value={r.condition}
                        disabled={busyAction !== null}
                        onChange={(e) => void onUpdateRoad(r.id, e.target.value as RoadCondition)}
                      >
                        <option value="clear">clear</option>
                        <option value="congested">congested</option>
                        <option value="flooded">flooded</option>
                        <option value="blocked">blocked</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Simulation Event Logs */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Simulation Event Logs ({allEvents.length})</h2>
        </div>
        {allEvents.length === 0 ? (
          <div className="empty-state">No simulation events recorded yet.</div>
        ) : (
          <div className="table-wrap" style={{ maxHeight: '280px', overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Category</th>
                  <th>Message</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {allEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>
                      <span className={`badge ${ev.level === 'critical' ? 'badge-red' : ev.level === 'warn' ? 'badge-amber' : 'badge-cyan'}`}>
                        {ev.level.toUpperCase()}
                      </span>
                    </td>
                    <td>{ev.category}</td>
                    <td>{ev.message}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(ev.createdAt).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmResetOpen}
        title="Reset Simulated Scenario"
        description={`Reset "${simulation.name}" back to Tick #0? All active dispatches, proposals, and decisions for this run will be restored to the initial scenario seed.`}
        confirmLabel="Confirm Reset"
        confirmKind="danger"
        busy={busyAction !== null}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          void onControl('reset');
        }}
      />
    </div>
  );
}
