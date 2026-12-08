import type { SqlDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';
import type { PipelineRunResult } from '@reliefmesh/shared';
import { loadMeshContext } from './repository.js';
import { runPriorityAgent } from './priorityAgent.js';
import { runHazardAgent } from './hazardAgent.js';
import { runRoutingAgent } from './routingAgent.js';
import { runDispatchAgent } from './dispatchAgent.js';
import { runShelterAgent } from './shelterAgent.js';
import { runCoordinationAgent } from './coordinationAgent.js';

/**
 * Runs the complete sequential six-agent orchestration pipeline inside a database transaction.
 * Stages:
 *   1. PriorityAgent -> 2. HazardAgent -> 3. RoutingAgent ->
 *   4. DispatchAgent -> 5. ShelterAgent -> 6. CoordinationAgent
 * Produces `pending_approval` dispatch proposals ONLY; never creates live dispatches without human sign-off.
 */
export async function runOrchestrationPipeline(
  db: SqlDatabase,
  simulationId: string,
  nowMs = Date.now()
): Promise<PipelineRunResult> {
  const cycleId = `cyc-${nowMs}-${randomUUID().slice(0, 6)}`;

  return db.transaction(async () => {
    if (db.engine === 'postgres') {
      await db.prepare('SELECT id FROM simulations WHERE id = ? FOR UPDATE').get(simulationId);
    }
    const ctx = await loadMeshContext(db, simulationId, cycleId, nowMs);

    // Execute the 6 agents sequentially
    runPriorityAgent(ctx);
    runHazardAgent(ctx);
    runRoutingAgent(ctx);
    runDispatchAgent(ctx);
    runShelterAgent(ctx);
    const { approvedProposalsToStage, actionPlan } = runCoordinationAgent(ctx);

    // Persist updated incidents (priority score, breakdown, status)
    const updateIncident = db.prepare(`
      UPDATE incidents
      SET priority_score = ?, priority_breakdown_json = ?, status = ?, updated_at = ?
      WHERE id = ?
    `);
    for (const inc of ctx.incidents) {
      await updateIncident.run(
        inc.priorityScore,
        inc.priorityBreakdown ? JSON.stringify(inc.priorityBreakdown) : null,
        inc.status,
        ctx.nowIso,
        inc.id
      );
    }

    // Persist updated sector hazard levels
    const updateSector = db.prepare(`
      UPDATE sectors SET hazard_level = ? WHERE id = ?
    `);
    for (const sec of ctx.sectors) {
      await updateSector.run(sec.hazardLevel, sec.id);
    }

    // Persist updated road risk/conditions
    const updateRoad = db.prepare(`
      UPDATE road_segments
      SET condition = ?, flood_severity = ?, env_risk = ?, blockage_reason = ?, updated_at = ?
      WHERE id = ?
    `);
    for (const road of ctx.roads) {
      await updateRoad.run(
        road.condition,
        road.floodSeverity,
        road.envRisk,
        road.blockageReason,
        ctx.nowIso,
        road.id
      );
    }

    // Persist updated shelter statuses
    const updateShelter = db.prepare(`
      UPDATE shelters SET status = ?, updated_at = ? WHERE id = ?
    `);
    for (const sh of ctx.shelters) {
      await updateShelter.run(sh.status, ctx.nowIso, sh.id);
    }

    // Expire stale pending proposals
    const expireProposal = db.prepare(`
      UPDATE dispatch_proposals SET status = 'expired' WHERE id = ? AND status = 'pending_approval'
    `);
    for (const expiredId of ctx.expiredProposalIds) {
      await expireProposal.run(expiredId);
    }

    // Insert new pending_approval proposals
    const insertProposal = db.prepare(`
      INSERT INTO dispatch_proposals (
        id, simulation_id, cycle_id, incident_id, vehicle_id, shelter_id,
        supply_allocation_json, selected_route_json, alternative_route_json,
        eta_min, route_risk_score, safety_explanation, priority_score, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?)
    `);
    for (const prop of approvedProposalsToStage) {
      await insertProposal.run(
        prop.id,
        prop.simulationId,
        prop.cycleId,
        prop.incidentId,
        prop.vehicleId,
        prop.shelterId,
        prop.supplyAllocation ? JSON.stringify(prop.supplyAllocation) : null,
        JSON.stringify(prop.selectedRoute),
        prop.alternativeRoute ? JSON.stringify(prop.alternativeRoute) : null,
        prop.etaMin,
        prop.routeRiskScore,
        prop.safetyExplanation,
        prop.priorityScore,
        prop.createdAt
      );
    }

    // Insert coordinated Action Plan
    await db.prepare(`
      INSERT INTO action_plans (
        id, simulation_id, cycle_id, summary, conflicts_detected_count,
        conflicts_resolved_json, proposals_created_count, is_simulated, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      actionPlan.id,
      actionPlan.simulationId,
      actionPlan.cycleId,
      actionPlan.summary,
      actionPlan.conflictsDetectedCount,
      JSON.stringify(actionPlan.conflictsResolved),
      actionPlan.proposalsCreatedCount,
      actionPlan.createdAt
    );

    // Persist all agent decisions
    const insertDecision = db.prepare(`
      INSERT INTO agent_decisions (
        id, simulation_id, cycle_id, agent_name, stage_order, target_type, target_id,
        decision_summary, rationale, confidence, inputs_json, outputs_json, is_simulated, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const [idx, d] of ctx.decisions.entries()) {
      await insertDecision.run(
        `dec-${cycleId}-${idx + 1}`,
        simulationId,
        cycleId,
        d.agentName,
        d.stageOrder,
        d.targetType,
        d.targetId,
        d.decisionSummary,
        d.rationale,
        d.confidence,
        JSON.stringify(d.inputsJson),
        JSON.stringify(d.outputsJson),
        ctx.nowIso
      );
    }

    // Persist event logs
    const insertEvent = db.prepare(`
      INSERT INTO event_logs (
        id, simulation_id, level, category, message, metadata_json, is_simulated, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const [idx, ev] of ctx.events.entries()) {
      await insertEvent.run(
        `evt-${cycleId}-${idx + 1}`,
        simulationId,
        ev.level,
        ev.category,
        ev.message,
        JSON.stringify(ev.metadataJson),
        ctx.nowIso
      );
    }

    return {
      cycleId,
      simulationId,
      incidentsEvaluated: ctx.incidents.filter((i) => i.status !== 'resolved').length,
      proposalsCreated: approvedProposalsToStage,
      expiredProposalIds: ctx.expiredProposalIds,
      conflictsResolved: ctx.conflictsResolved,
      actionPlan,
      decisionsCount: ctx.decisions.length,
      isSimulated: true,
    };
  });
}
