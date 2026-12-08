import { useEffect, useState } from 'react';
import type { HealthResponse } from '@reliefmesh/shared';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: HealthResponse }
  | { status: 'error'; message: string };

export function App() {
  const [health, setHealth] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/health', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as HealthResponse;
      })
      .then((data) => {
        setHealth({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setHealth({
          status: 'error',
          message: err instanceof Error ? err.message : 'Unable to reach backend API',
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="#38bdf8" strokeWidth="1.75" />
            <path d="M12 6v12M6 12h12" stroke="#34d399" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
          <span>ReliefMesh AI</span>
        </div>
        <span className="badge-sim">SIMULATED TACTICAL ENVIRONMENT</span>
      </header>

      <main className="main-panel">
        <section className="card">
          <h1 style={{ marginTop: 0, fontSize: '1.25rem' }}>
            Phase 1 Workspace &amp; Platform Bootstrap
          </h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Live system connectivity check between the React TypeScript frontend, Express backend,
            and SQLite database (<code>node:sqlite</code>).
          </p>

          {health.status === 'loading' && (
            <p style={{ color: 'var(--accent-cyan)' }}>Checking backend health...</p>
          )}

          {health.status === 'error' && (
            <div className="error-box" role="alert">
              Backend health check failed: {health.message}
            </div>
          )}

          {health.status === 'ready' && (
            <div className="status-grid">
              <div className="metric">
                <div className="metric-label">API Status</div>
                <div className="metric-value" style={{ color: 'var(--accent-emerald)' }}>
                  {health.data.status.toUpperCase()} ({health.data.service})
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Database Engine</div>
                <div className="metric-value">
                  {health.data.database.engine} | WAL: {String(health.data.database.walMode)} | FK:{' '}
                  {String(health.data.database.foreignKeys)}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Migrations &amp; Scenarios</div>
                <div className="metric-value">
                  {health.data.database.migrationsApplied} applied /{' '}
                  {health.data.database.simulationCount} seeded
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Runtime</div>
                <div className="metric-value">{health.data.runtime}</div>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
