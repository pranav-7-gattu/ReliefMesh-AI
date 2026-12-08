import type { SimulationRecord } from '@reliefmesh/shared';
import type { SseStatus } from '../hooks/useReliefMesh';
import { BrandLogo } from './Icons';
import { GenericStatusBadge, SimulatedBadge } from './StatusBadges';

interface TopCommandBarProps {
  simulations: SimulationRecord[];
  activeSimulation: SimulationRecord | null;
  sseStatus: SseStatus;
  busyAction: string | null;
  onSelectSimulation: (id: string) => void;
  onControl: (action: 'start' | 'pause' | 'resume' | 'step') => void;
  onOpenSos: () => void;
}

export function TopCommandBar({
  simulations,
  activeSimulation,
  sseStatus,
  busyAction,
  onSelectSimulation,
  onControl,
  onOpenSos,
}: TopCommandBarProps) {
  const isRunning = activeSimulation?.status === 'running';
  const simTime = activeSimulation
    ? new Date(activeSimulation.simulatedTimeIso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--:--';

  return (
    <header className="topbar">
      <div className="brand-block">
        <BrandLogo />
        <div>
          <div className="brand-title">
            <span>ReliefMesh AI</span>
            <SimulatedBadge label="SIMULATED ENVIRONMENT" />
          </div>
          <div className="brand-tagline">
            One emergency. Multiple intelligent agents. One coordinated response.
          </div>
        </div>
      </div>

      <div className="topbar-controls">
        {activeSimulation && (
          <>
            <select
              aria-label="Active disaster simulation"
              className="select select-inline"
              value={activeSimulation.id}
              onChange={(e) => onSelectSimulation(e.target.value)}
            >
              {simulations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <div className="sim-clock" title="Simulated scenario clock and tick counter">
              <GenericStatusBadge value={activeSimulation.status} />
              <span>Tick #{activeSimulation.tickCount}</span>
              <span style={{ color: 'var(--cyan)' }}>{simTime}</span>
            </div>

            {isRunning ? (
              <button
                type="button"
                className="btn btn-warn btn-sm"
                disabled={busyAction !== null}
                onClick={() => onControl('pause')}
              >
                Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={busyAction !== null}
                onClick={() => onControl(activeSimulation.status === 'paused' ? 'resume' : 'start')}
              >
                {activeSimulation.status === 'paused' ? 'Resume' : 'Start'}
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm"
              disabled={busyAction !== null}
              onClick={() => onControl('step')}
            >
              Step +1
            </button>
          </>
        )}

        <span
          className={`badge ${
            sseStatus === 'connected'
              ? 'badge-green'
              : sseStatus === 'reconnecting' || sseStatus === 'connecting'
                ? 'badge-amber'
                : 'badge-red'
          }`}
          title="Live Server-Sent Events stream status"
        >
          <span className={`pulse-dot ${sseStatus === 'connected' ? 'live' : ''}`} />
          SSE: {sseStatus}
        </span>

        <button type="button" className="btn btn-danger btn-sm" onClick={onOpenSos}>
          + Report SOS
        </button>
      </div>
    </header>
  );
}
