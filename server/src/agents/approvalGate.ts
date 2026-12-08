import type { SqlDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';
import type { RoutePath, SupplyAllocation } from '@reliefmesh/shared';

export class ApprovalGateError extends Error {
  constructor(
    public readonly code: 'NOT_FOUND' | 'INVALID_STATUS' | 'RESOURCE_UNAVAILABLE' | 'ROUTE_BLOCKED' | 'INSUFFICIENT_STOCK',
    message: string
  ) {
    super(message);
    this.name = 'ApprovalGateError';
  }
}

export interface ApprovalResult {
  proposalId: string;
  dispatchId: string;
  vehicleId: string;
  incidentId: string;
  status: 'approved';
}

export interface RejectionResult {
  proposalId: string;
  incidentId: string;
  status: 'rejected';
  rejectionReason: string;
}

/**
 * Human Approval Gate: converts a `pending_approval` AI proposal into an active `dispatch`
 * after re-validating live vehicle availability, road non-blocked status, and depot stock.
 */
export async function approveDispatchProposal(
  db: SqlDatabase,
  proposalId: string,
  reviewedBy = 'human_dispatcher'
): Promise<ApprovalResult> {
  const nowIso = new Date().toISOString();

  const result = await db.transaction(async (): Promise<ApprovalResult | ApprovalGateError> => {
    const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
    const proposal = await db
      .prepare(`SELECT * FROM dispatch_proposals WHERE id = ?${lockSuffix}`)
      .get(proposalId) as Record<string, unknown> | undefined;

    if (!proposal) {
      throw new ApprovalGateError('NOT_FOUND', `Dispatch proposal "${proposalId}" not found.`);
    }
    if (proposal.status !== 'pending_approval') {
      throw new ApprovalGateError(
        'INVALID_STATUS',
        `Proposal "${proposalId}" cannot be approved from status "${String(proposal.status)}".`
      );
    }

    const simulationId = String(proposal.simulation_id);
    const incidentId = String(proposal.incident_id);
    const vehicleId = String(proposal.vehicle_id);
    const shelterId = proposal.shelter_id ? String(proposal.shelter_id) : null;

    const vehicle = await db
      .prepare(`SELECT id, callsign, status FROM vehicles WHERE id = ?${lockSuffix}`)
      .get(vehicleId) as { id: string; callsign: string; status: string } | undefined;

    if (!vehicle || vehicle.status !== 'available') {
      await db.prepare("UPDATE dispatch_proposals SET status = 'expired' WHERE id = ?").run(proposalId);
      return new ApprovalGateError(
        'RESOURCE_UNAVAILABLE',
        `Vehicle "${vehicle?.callsign ?? vehicleId}" is no longer available; proposal expired.`
      );
    }

    const incident = await db
      .prepare(`SELECT id, status FROM incidents WHERE id = ?${lockSuffix}`)
      .get(incidentId) as { id: string; status: string } | undefined;

    if (!incident || incident.status === 'resolved' || incident.status === 'dispatched' || incident.status === 'in_progress') {
      await db.prepare("UPDATE dispatch_proposals SET status = 'expired' WHERE id = ?").run(proposalId);
      return new ApprovalGateError(
        'RESOURCE_UNAVAILABLE',
        `Incident "${incidentId}" is already "${incident?.status ?? 'missing'}".`
      );
    }

    const selectedRoute = JSON.parse(String(proposal.selected_route_json)) as RoutePath;
    const roadIds = selectedRoute.steps
      .map((s) => s.roadSegmentId)
      .filter((id): id is string => id !== null);

    if (proposal.supply_allocation_json) {
      const alloc = JSON.parse(String(proposal.supply_allocation_json)) as SupplyAllocation;
      const depot = await db
        .prepare(`SELECT * FROM supply_depots WHERE id = ?${lockSuffix}`)
        .get(alloc.depotId) as Record<string, unknown> | undefined;

      if (
        !depot ||
        Number(depot.food_units) < alloc.foodUnits ||
        Number(depot.water_units) < alloc.waterUnits ||
        Number(depot.medical_kits) < alloc.medicalKits ||
        Number(depot.generator_units) < alloc.generatorUnits
      ) {
        throw new ApprovalGateError(
          'INSUFFICIENT_STOCK',
          `Depot "${alloc.depotName}" lacks required supplies for approval.`
        );
      }

      await db.prepare(`
        UPDATE supply_depots
        SET food_units = food_units - ?,
            water_units = water_units - ?,
            medical_kits = medical_kits - ?,
            generator_units = generator_units - ?,
            updated_at = ?
        WHERE id = ?
      `).run(alloc.foodUnits, alloc.waterUnits, alloc.medicalKits, alloc.generatorUnits, nowIso, alloc.depotId);
    }

    if (shelterId) {
      const shelter = await db
        .prepare(`SELECT id, name, status, capacity_total, occupancy_current FROM shelters WHERE id = ?${lockSuffix}`)
        .get(shelterId) as
        | { id: string; name: string; status: string; capacity_total: number; occupancy_current: number }
        | undefined;

      if (
        !shelter ||
        shelter.status === 'full' ||
        shelter.status === 'offline' ||
        shelter.occupancy_current >= shelter.capacity_total
      ) {
        await db.prepare("UPDATE dispatch_proposals SET status = 'expired' WHERE id = ?").run(proposalId);
        return new ApprovalGateError(
          'RESOURCE_UNAVAILABLE',
          `Shelter "${shelter?.name ?? shelterId}" is full or offline; proposal expired.`
        );
      }
    }

    if (roadIds.length > 0) {
      const blockedRoads = await db
        .prepare(
          `SELECT id, name, condition FROM road_segments WHERE id IN (${roadIds.map(() => '?').join(',')}) ORDER BY id${lockSuffix}`
        )
        .all(...roadIds) as Array<{ id: string; name: string; condition: string }>;
      const blockedCheck = blockedRoads.find((road) => road.condition === 'blocked');

      if (blockedCheck) {
        await db.prepare("UPDATE dispatch_proposals SET status = 'expired' WHERE id = ?").run(proposalId);
        return new ApprovalGateError(
          'ROUTE_BLOCKED',
          `Road "${blockedCheck.name}" became blocked before approval; proposal expired.`
        );
      }
    }

    const dispatchId = `dsp-${Date.now()}-${randomUUID().slice(0, 6)}`;

    await db.prepare(`
      UPDATE dispatch_proposals
      SET status = 'approved', reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(reviewedBy, nowIso, proposalId);

    await db.prepare(`
      INSERT INTO dispatches (
        id, simulation_id, proposal_id, incident_id, vehicle_id, shelter_id,
        route_json, eta_min, route_risk_score, status, approved_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_route', ?, ?)
    `).run(
      dispatchId,
      simulationId,
      proposalId,
      incidentId,
      vehicleId,
      shelterId,
      JSON.stringify(selectedRoute),
      Number(proposal.eta_min),
      Number(proposal.route_risk_score),
      reviewedBy,
      nowIso
    );

    await db.prepare(`
      UPDATE vehicles
      SET status = 'en_route', assigned_incident_id = ?, route_json = ?, updated_at = ?
      WHERE id = ?
    `).run(incidentId, JSON.stringify(selectedRoute), nowIso, vehicleId);

    await db.prepare(`
      UPDATE incidents SET status = 'dispatched', updated_at = ? WHERE id = ?
    `).run(nowIso, incidentId);

    await db.prepare(`
      INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
      VALUES (?, ?, 'info', 'human_approval', ?, ?, 1, ?)
    `).run(
      `evt-app-${randomUUID().slice(0, 8)}`,
      simulationId,
      `Human dispatcher (${reviewedBy}) approved proposal ${proposalId}; ${vehicle.callsign} dispatched [SIMULATED].`,
      JSON.stringify({ proposalId, dispatchId, vehicleId, incidentId }),
      nowIso
    );

    return {
      proposalId,
      dispatchId,
      vehicleId,
      incidentId,
      status: 'approved',
    };
  });
  if (result instanceof ApprovalGateError) throw result;
  return result;
}

export async function rejectDispatchProposal(
  db: SqlDatabase,
  proposalId: string,
  reviewedBy = 'human_dispatcher',
  rejectionReason = 'Rejected by human dispatcher'
): Promise<RejectionResult> {
  const nowIso = new Date().toISOString();

  return db.transaction(async () => {
    const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
    const proposal = await db
      .prepare(`SELECT id, simulation_id, incident_id, vehicle_id, status FROM dispatch_proposals WHERE id = ?${lockSuffix}`)
      .get(proposalId) as
      | { id: string; simulation_id: string; incident_id: string; vehicle_id: string; status: string }
      | undefined;

    if (!proposal) {
      throw new ApprovalGateError('NOT_FOUND', `Dispatch proposal "${proposalId}" not found.`);
    }
    if (proposal.status !== 'pending_approval') {
      throw new ApprovalGateError(
        'INVALID_STATUS',
        `Proposal "${proposalId}" cannot be rejected from status "${proposal.status}".`
      );
    }

    await db.prepare(`SELECT id FROM incidents WHERE id = ?${lockSuffix}`).get(proposal.incident_id);

    await db.prepare(`
      UPDATE dispatch_proposals
      SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(rejectionReason, reviewedBy, nowIso, proposalId);

    const remainingPending = await db
      .prepare(
        "SELECT COUNT(*) AS count FROM dispatch_proposals WHERE incident_id = ? AND status = 'pending_approval'"
      )
      .get(proposal.incident_id) as { count: number };

    if (Number(remainingPending.count) === 0) {
      await db.prepare(`
        UPDATE incidents
        SET status = CASE WHEN status = 'proposed' THEN 'triaged' ELSE status END,
            updated_at = ?
        WHERE id = ?
      `).run(nowIso, proposal.incident_id);
    }

    await db.prepare(`
      INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
      VALUES (?, ?, 'warn', 'human_approval', ?, ?, 1, ?)
    `).run(
      `evt-rej-${randomUUID().slice(0, 8)}`,
      proposal.simulation_id,
      `Human dispatcher (${reviewedBy}) rejected proposal ${proposalId}: ${rejectionReason} [SIMULATED].`,
      JSON.stringify({ proposalId, incidentId: proposal.incident_id, vehicleId: proposal.vehicle_id }),
      nowIso
    );

    return {
      proposalId,
      incidentId: proposal.incident_id,
      status: 'rejected',
      rejectionReason,
    };
  });
}
