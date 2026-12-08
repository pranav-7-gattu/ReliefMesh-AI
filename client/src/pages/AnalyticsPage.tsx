import type { AnalyticsComparisonResponse, ComparisonMetricSet } from '@reliefmesh/shared';
import { SimulatedBadge } from '../components/StatusBadges';

interface AnalyticsPageProps {
  analytics: AnalyticsComparisonResponse | null;
}

const METRIC_ROWS: Array<{
  key: keyof ComparisonMetricSet;
  label: string;
  unit: string;
  lowerIsBetter?: boolean;
}> = [
  { key: 'avgResponseTimeMin', label: 'Average Response Time', unit: 'min', lowerIsBetter: true },
  { key: 'incidentsResolved', label: 'Incidents Resolved', unit: '' },
  { key: 'pendingIncidents', label: 'Pending Incidents', unit: '', lowerIsBetter: true },
  { key: 'populationServed', label: 'Population Served', unit: 'people' },
  { key: 'vulnerablePopulationServed', label: 'Vulnerable Population Served', unit: 'people' },
  { key: 'successfulDeliveries', label: 'Successful Deliveries', unit: '' },
  { key: 'failedOrDelayedDeliveries', label: 'Failed or Delayed Deliveries', unit: '', lowerIsBetter: true },
  { key: 'resourceUtilizationPct', label: 'Resource Utilisation', unit: '%' },
  { key: 'shelterOccupancyPct', label: 'Shelter Occupancy', unit: '%' },
  { key: 'incidentCoveragePct', label: 'Incident Coverage', unit: '%' },
  { key: 'avgRouteRisk', label: 'Average Route Risk', unit: '', lowerIsBetter: true },
];

export function AnalyticsPage({ analytics }: AnalyticsPageProps) {
  if (!analytics) {
    return <div className="empty-state">Loading analytics comparison from /api/analytics/comparison...</div>;
  }

  const { beforeBaseline, afterCurrent, deltas, metricExplanations } = analytics;

  // Percentage comparison bars for lightweight SVG visualization
  const chartBars = [
    { label: 'Incident Coverage %', before: beforeBaseline.incidentCoveragePct, after: afterCurrent.incidentCoveragePct, max: 100 },
    { label: 'Resource Utilisation %', before: beforeBaseline.resourceUtilizationPct, after: afterCurrent.resourceUtilizationPct, max: 100 },
    { label: 'Shelter Occupancy %', before: beforeBaseline.shelterOccupancyPct, after: afterCurrent.shelterOccupancyPct, max: 100 },
    { label: 'Avg ETA (min)', before: beforeBaseline.avgResponseTimeMin, after: afterCurrent.avgResponseTimeMin, max: Math.max(35, beforeBaseline.avgResponseTimeMin ?? 0, afterCurrent.avgResponseTimeMin ?? 0) },
    { label: 'Avg Route Risk (x100)', before: Math.round((beforeBaseline.avgRouteRisk ?? 0) * 100), after: Math.round((afterCurrent.avgRouteRisk ?? 0) * 100), max: 100 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Analytics &amp; Impact Comparison
            <SimulatedBadge label="MEASURED SIMULATED STATE VS BASELINE" />
          </h1>
          <p className="page-subtitle">
            Before AI Intervention (pre-coordination baseline snapshot) vs After AI Coordination (live SQLite measurements at Tick #{analytics.tickCount}).
          </p>
        </div>
      </div>

      {/* Headline SVG Grouped Bar Comparison */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Before vs After Coordination (Lightweight SVG Chart)</h2>
          <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.76rem' }}>
            <span style={{ color: 'var(--amber)' }}>■ Before Baseline (Scenario Start)</span>
            <span style={{ color: 'var(--cyan)' }}>■ After AI Coordination (Measured)</span>
          </div>
        </div>

        <svg viewBox="0 0 720 220" style={{ width: '100%', height: 'auto' }} role="img" aria-label="Before and after coordination comparison bar chart">
          {chartBars.map((item, idx) => {
            const yBase = 24 + idx * 38;
            const beforeW = Math.max(2, ((item.before ?? 0) / item.max) * 380);
            const afterW = Math.max(2, ((item.after ?? 0) / item.max) * 380);
            return (
              <g key={item.label}>
                <text x="8" y={yBase + 14} fill="#cbd5e1" fontSize="11" fontWeight="600">
                  {item.label}
                </text>
                <rect x="190" y={yBase} width={beforeW} height="10" rx="3" fill="#fbbf24" opacity="0.85" />
                <text x={196 + beforeW} y={yBase + 9} fill="#fbbf24" fontSize="10">
                  {item.before ?? 'n/a'}
                </text>
                <rect x="190" y={yBase + 13} width={afterW} height="10" rx="3" fill="#38bdf8" />
                <text x={196 + afterW} y={yBase + 22} fill="#38bdf8" fontSize="10">
                  {item.after ?? 'n/a'}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* Full Metric Table + Explanations */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Complete Intervention Metrics &amp; Formulas</h2>
          <span className="badge badge-muted">Source: GET /api/analytics/comparison</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Before (Baseline)</th>
                <th>After (Measured)</th>
                <th>Delta</th>
                <th>Calculation Methodology</th>
              </tr>
            </thead>
            <tbody>
              {METRIC_ROWS.map((row) => {
                const beforeVal = beforeBaseline[row.key];
                const afterVal = afterCurrent[row.key];
                const delta = deltas[row.key];
                const suffix = row.unit ? ` ${row.unit}` : '';
                const favorable =
                  delta === null || delta === 0
                    ? 'var(--text-secondary)'
                    : row.lowerIsBetter
                      ? delta < 0
                        ? 'var(--green)'
                        : 'var(--amber)'
                      : delta > 0
                        ? 'var(--green)'
                        : 'var(--amber)';

                return (
                  <tr key={row.key}>
                    <td><strong>{row.label}</strong></td>
                    <td>{beforeVal}{suffix}</td>
                    <td><strong>{afterVal}{suffix}</strong></td>
                    <td style={{ color: favorable, fontWeight: 700 }}>
                      {delta === null ? 'n/a' : delta > 0 ? `+${delta}` : delta}{delta === null ? '' : suffix}
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                      {metricExplanations[row.key]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
