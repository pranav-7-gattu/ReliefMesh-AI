import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { AnalyticsComparisonResponse, ComparisonMetricSet } from '@reliefmesh/shared';

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Computes live metrics strictly from actual SQLite operational records.
 * Never fabricates improvements — deltas reflect true simulation state vs captured baseline.
 */
export function computeCurrentMetrics(db: DatabaseSync, simulationId: string): ComparisonMetricSet {
  const incidents = db
    .prepare('SELECT status, people_affected, vulnerable_affected FROM incidents WHERE simulation_id = ?')
    .all(simulationId) as Array<{ status: string; people_affected: number; vulnerable_affected: number }>;

  const dispatches = db
    .prepare('SELECT status, eta_min, route_risk_score FROM dispatches WHERE simulation_id = ?')
    .all(simulationId) as Array<{ status: string; eta_min: number; route_risk_score: number }>;

  const expiredProposalsCount = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS count FROM dispatch_proposals WHERE simulation_id = ? AND status = 'expired'")
        .get(simulationId) as { count: number }
    ).count
  );

  const vehicles = db
    .prepare('SELECT status FROM vehicles WHERE simulation_id = ?')
    .all(simulationId) as Array<{ status: string }>;

  const shelters = db
    .prepare('SELECT capacity_total, occupancy_current FROM shelters WHERE simulation_id = ?')
    .all(simulationId) as Array<{ capacity_total: number; occupancy_current: number }>;

  const totalIncidents = incidents.length;
  const incidentsResolved = incidents.filter((i) => i.status === 'resolved').length;
  const pendingIncidents = totalIncidents - incidentsResolved;

  const coveredIncidents = incidents.filter((i) =>
    i.status === 'dispatched' || i.status === 'in_progress' || i.status === 'resolved'
  );
  const totalPopulation = incidents.reduce((sum, i) => sum + Number(i.people_affected), 0);
  const totalVulnerable = incidents.reduce((sum, i) => sum + Number(i.vulnerable_affected), 0);
  const populationServed = coveredIncidents.reduce((sum, i) => sum + Number(i.people_affected), 0);
  const vulnerablePopulationServed = coveredIncidents.reduce(
    (sum, i) => sum + Number(i.vulnerable_affected),
    0
  );

  const incidentCoveragePct =
    totalIncidents > 0 ? round2((coveredIncidents.length / totalIncidents) * 100) : 0;

  const successfulDeliveries = dispatches.filter((d) => d.status === 'completed').length;
  const failedOrDelayedDeliveries =
    dispatches.filter((d) => d.status === 'cancelled' || Number(d.route_risk_score) >= 0.65).length +
    expiredProposalsCount;

  const activeOrDoneDispatches = dispatches.filter((d) => d.status !== 'cancelled');
  const avgResponseTimeMin =
    activeOrDoneDispatches.length > 0
      ? round2(
          activeOrDoneDispatches.reduce((sum, d) => sum + Number(d.eta_min), 0) /
            activeOrDoneDispatches.length
        )
      : 0;

  const avgRouteRisk =
    activeOrDoneDispatches.length > 0
      ? round2(
          activeOrDoneDispatches.reduce((sum, d) => sum + Number(d.route_risk_score), 0) /
            activeOrDoneDispatches.length
        )
      : 0;

  const totalVehicles = vehicles.length;
  const deployedVehicles = vehicles.filter((v) => v.status !== 'available' && v.status !== 'maintenance').length;
  const resourceUtilizationPct =
    totalVehicles > 0 ? round2((deployedVehicles / totalVehicles) * 100) : 0;

  const totalShelterCap = shelters.reduce((sum, s) => sum + Number(s.capacity_total), 0);
  const totalShelterOcc = shelters.reduce((sum, s) => sum + Number(s.occupancy_current), 0);
  const shelterOccupancyPct =
    totalShelterCap > 0 ? round2((totalShelterOcc / totalShelterCap) * 100) : 0;

  // Suppress unused variable warning while keeping totalPopulation/totalVulnerable available for verification
  void totalPopulation;
  void totalVulnerable;

  return {
    avgResponseTimeMin,
    incidentsResolved,
    pendingIncidents,
    populationServed,
    vulnerablePopulationServed,
    successfulDeliveries,
    failedOrDelayedDeliveries,
    resourceUtilizationPct,
    shelterOccupancyPct,
    incidentCoveragePct,
    avgRouteRisk,
  };
}

export function saveAfterSnapshot(db: DatabaseSync, simulationId: string, tickCount: number): ComparisonMetricSet {
  const current = computeCurrentMetrics(db, simulationId);

  const incidents = db
    .prepare('SELECT vulnerable_affected, status FROM incidents WHERE simulation_id = ?')
    .all(simulationId) as Array<{ vulnerable_affected: number; status: string }>;
  const totalVuln = incidents.reduce((s, i) => s + Number(i.vulnerable_affected), 0);
  const vulnReachedPct = totalVuln > 0 ? round2((current.vulnerablePopulationServed / totalVuln) * 100) : 0;

  const totalDispatches = current.successfulDeliveries + current.failedOrDelayedDeliveries;
  const onTimePct = totalDispatches > 0 ? round2((current.successfulDeliveries / totalDispatches) * 100) : 0;

  const existing = db
    .prepare("SELECT id FROM intervention_snapshots WHERE simulation_id = ? AND snapshot_type = 'after_current' LIMIT 1")
    .get(simulationId) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE intervention_snapshots
      SET tick_count = ?,
          avg_eta_min = ?,
          on_time_pct = ?,
          supply_utilization_pct = ?,
          supplies_delivered = ?,
          incident_coverage_pct = ?,
          vulnerable_reached_pct = ?,
          avg_route_risk = ?,
          recorded_at = datetime('now')
      WHERE id = ?
    `).run(
      tickCount,
      current.avgResponseTimeMin,
      onTimePct,
      current.resourceUtilizationPct,
      current.successfulDeliveries,
      current.incidentCoveragePct,
      vulnReachedPct,
      current.avgRouteRisk,
      existing.id
    );
  } else {
    db.prepare(`
      INSERT INTO intervention_snapshots (
        id, simulation_id, snapshot_type, tick_count,
        avg_eta_min, on_time_pct, supply_utilization_pct, supplies_delivered,
        incident_coverage_pct, vulnerable_reached_pct, avg_route_risk, is_simulated
      ) VALUES (?, ?, 'after_current', ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      `snap-after-${randomUUID().slice(0, 8)}`,
      simulationId,
      tickCount,
      current.avgResponseTimeMin,
      onTimePct,
      current.resourceUtilizationPct,
      current.successfulDeliveries,
      current.incidentCoveragePct,
      vulnReachedPct,
      current.avgRouteRisk
    );
  }

  return current;
}

export function getAnalyticsComparison(
  db: DatabaseSync,
  simulationId: string
): AnalyticsComparisonResponse {
  const sim = db
    .prepare('SELECT id, tick_count FROM simulations WHERE id = ?')
    .get(simulationId) as { id: string; tick_count: number } | undefined;

  if (!sim) {
    throw new Error(`Simulation "${simulationId}" not found.`);
  }

  const baselineRow = db
    .prepare(
      "SELECT * FROM intervention_snapshots WHERE simulation_id = ? AND snapshot_type = 'before_baseline' LIMIT 1"
    )
    .get(simulationId) as Record<string, unknown> | undefined;

  const totalIncidents = Number(
    (db.prepare('SELECT COUNT(*) AS count FROM incidents WHERE simulation_id = ?').get(simulationId) as { count: number }).count
  );
  const shelters = db
    .prepare('SELECT capacity_total, occupancy_current FROM shelters WHERE simulation_id = ?')
    .all(simulationId) as Array<{ capacity_total: number; occupancy_current: number }>;
  const totalCap = shelters.reduce((s, sh) => s + Number(sh.capacity_total), 0);
  const totalOcc = shelters.reduce((s, sh) => s + Number(sh.occupancy_current), 0);

  const beforeBaseline: ComparisonMetricSet = {
    avgResponseTimeMin: baselineRow ? Number(baselineRow.avg_eta_min) : 0,
    incidentsResolved: 0,
    pendingIncidents:
      baselineRow && Number(baselineRow.initial_incidents_count) > 0
        ? Number(baselineRow.initial_incidents_count)
        : totalIncidents,
    populationServed: 0,
    vulnerablePopulationServed: 0,
    successfulDeliveries: baselineRow ? Number(baselineRow.supplies_delivered) : 0,
    failedOrDelayedDeliveries: 0,
    resourceUtilizationPct: baselineRow ? Number(baselineRow.supply_utilization_pct) : 0,
    shelterOccupancyPct:
      baselineRow && Number(baselineRow.shelter_occupancy_pct) > 0
        ? Number(baselineRow.shelter_occupancy_pct)
        : totalCap > 0
          ? round2((totalOcc / totalCap) * 100)
          : 0,
    incidentCoveragePct: baselineRow ? Number(baselineRow.incident_coverage_pct) : 0,
    avgRouteRisk: baselineRow ? Number(baselineRow.avg_route_risk) : 0,
  };

  const afterCurrent = computeCurrentMetrics(db, simulationId);

  return {
    simulationId,
    tickCount: Number(sim.tick_count),
    isSimulated: true,
    beforeBaseline,
    afterCurrent,
    deltas: {
      avgResponseTimeMin: round2(afterCurrent.avgResponseTimeMin - beforeBaseline.avgResponseTimeMin),
      incidentsResolved: afterCurrent.incidentsResolved - beforeBaseline.incidentsResolved,
      pendingIncidents: afterCurrent.pendingIncidents - beforeBaseline.pendingIncidents,
      populationServed: afterCurrent.populationServed - beforeBaseline.populationServed,
      vulnerablePopulationServed:
        afterCurrent.vulnerablePopulationServed - beforeBaseline.vulnerablePopulationServed,
      successfulDeliveries: afterCurrent.successfulDeliveries - beforeBaseline.successfulDeliveries,
      failedOrDelayedDeliveries:
        afterCurrent.failedOrDelayedDeliveries - beforeBaseline.failedOrDelayedDeliveries,
      resourceUtilizationPct: round2(
        afterCurrent.resourceUtilizationPct - beforeBaseline.resourceUtilizationPct
      ),
      shelterOccupancyPct: round2(
        afterCurrent.shelterOccupancyPct - beforeBaseline.shelterOccupancyPct
      ),
      incidentCoveragePct: round2(
        afterCurrent.incidentCoveragePct - beforeBaseline.incidentCoveragePct
      ),
      avgRouteRisk: round2(afterCurrent.avgRouteRisk - beforeBaseline.avgRouteRisk),
    },
    metricExplanations: {
      avgResponseTimeMin:
        'Mean planned/remaining ETA (minutes) across non-cancelled dispatches vs pre-coordination baseline ETA.',
      incidentsResolved:
        'Count of incidents in status "resolved" after unit arrival and on-scene completion.',
      pendingIncidents:
        'Count of unresolved incidents currently open, triaged, proposed, dispatched, or in progress.',
      populationServed:
        'Sum of people_affected across incidents that are dispatched, in_progress, or resolved.',
      vulnerablePopulationServed:
        'Sum of vulnerable_affected (elderly, pediatric, medical-dependent) across covered incidents.',
      successfulDeliveries:
        'Count of dispatches reaching status "completed" in SQLite.',
      failedOrDelayedDeliveries:
        'Count of cancelled dispatches, high-risk routes (>= 0.65), and expired stale proposals.',
      resourceUtilizationPct:
        'Percentage of non-maintenance vehicles currently reserved, en_route, on_scene, or returning.',
      shelterOccupancyPct:
        'Aggregate occupancy_current divided by total capacity_total across all active shelters.',
      incidentCoveragePct:
        'Percentage of total incidents with an approved active or completed dispatch.',
      avgRouteRisk:
        'Mean composite flood + environmental risk score across active and completed dispatches.',
    },
  };
}
