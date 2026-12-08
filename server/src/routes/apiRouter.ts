import { Router, type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SqlDatabase } from '../db/database.js';
import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  ConflictResolutionItem,
  DispatchRecord,
  EventLogRecord,
  RoutePath,
} from '@reliefmesh/shared';
import {
  ApprovalGateError,
  approveDispatchProposal,
  evaluateRouteWithAlternative,
  loadMeshContext,
  rejectDispatchProposal,
  runOrchestrationPipeline,
} from '../agents/index.js';
import { getAnalyticsComparison, saveAfterSnapshot } from '../services/analyticsService.js';
import { getDashboardSnapshot, resolveActiveSimulationId } from '../services/dashboardService.js';
import type { SseHub } from '../services/sseHub.js';
import { mapSimulationRow, type SimulationEngine } from '../simulation/engine.js';
import { createSimulationFromScenario } from '../simulation/scenarios.js';

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

function validateBody<TSchema extends z.ZodTypeAny>(schema: TSchema, body: unknown): z.infer<TSchema> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid request payload.', parsed.error.flatten());
  }
  return parsed.data as z.infer<TSchema>;
}

function parseLimit(raw: unknown, fallback: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(1, Math.trunc(num)));
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function handleNotFoundOrThrow(err: unknown): never {
  if (err instanceof HttpError) throw err;
  if (err instanceof ApprovalGateError) {
    const status = err.code === 'NOT_FOUND' ? 404 : 409;
    throw new HttpError(status, err.code, err.message);
  }
  if (err instanceof Error && /not found/i.test(err.message)) {
    throw new HttpError(404, 'NOT_FOUND', err.message);
  }
  throw err;
}

const createSimulationSchema = z.object({
  scenarioType: z.enum(['coastal_cyclone', 'urban_earthquake', 'flash_flood_valley']),
  name: z.string().trim().min(2).max(120).optional(),
});

const controlSimulationSchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'step', 'reset', 'set_speed']),
  speedMultiplier: z.union([z.literal(1), z.literal(2), z.literal(5)]).optional(),
});

const stressTestSchema = z.object({
  count: z.number().int().min(1).max(6).default(2),
});

const createIncidentSchema = z.object({
  simulationId: z.string().trim().min(1).optional(),
  sectorId: z.string().trim().min(1),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(3).max(500),
  category: z.enum(['medical', 'rescue', 'fire', 'flood', 'utility', 'supply']),
  severity: z.enum(['P1', 'P2', 'P3', 'P4']),
  peopleAffected: z.number().int().min(1).max(50000),
  vulnerableAffected: z.number().int().min(0).max(50000).default(0),
  casualtiesEst: z.number().int().min(0).max(10000).default(0),
}).superRefine((incident, context) => {
  if (incident.vulnerableAffected > incident.peopleAffected) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['vulnerableAffected'],
      message: 'Vulnerable population cannot exceed people affected.',
    });
  }
});

const updateIncidentSchema = z.object({
  status: z.enum(['open', 'triaged', 'proposed', 'dispatched', 'in_progress', 'resolved']).optional(),
  severity: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
  description: z.string().trim().min(3).max(500).optional(),
});

const approveProposalSchema = z.object({
  reviewedBy: z.string().trim().min(1).max(80).default('human_dispatcher'),
});

const rejectProposalSchema = z.object({
  reviewedBy: z.string().trim().min(1).max(80).default('human_dispatcher'),
  reason: z.string().trim().min(3).max(300),
  rerunAgents: z.boolean().default(true),
});

const manualDispatchSchema = z.object({
  simulationId: z.string().trim().min(1).optional(),
  incidentId: z.string().trim().min(1),
  vehicleId: z.string().trim().min(1),
  shelterId: z.string().trim().min(1).nullable().optional(),
  approvedBy: z.string().trim().min(1).max(80).default('human_dispatcher'),
});

const updateRoadSchema = z.object({
  condition: z.enum(['clear', 'congested', 'flooded', 'blocked']),
  blockageReason: z.string().trim().max(250).nullable().optional(),
  floodSeverity: z.number().min(0).max(1).optional(),
  envRisk: z.number().min(0).max(1).optional(),
});

const weatherOverrideSchema = z.object({
  simulationId: z.string().trim().min(1).optional(),
  sectorId: z.string().trim().min(1),
  condition: z.string().trim().min(2).max(100),
  windKph: z.number().min(0).max(300),
  rainfallMmHr: z.number().min(0).max(300),
  floodDepthM: z.number().min(0).max(10),
  visibilityKm: z.number().min(0).max(20),
});

const updateShelterSchema = z.object({
  occupancyCurrent: z.number().int().min(0).optional(),
  medicalBedsUsed: z.number().int().min(0).optional(),
  waterPct: z.number().min(0).max(100).optional(),
  powerPct: z.number().min(0).max(100).optional(),
  status: z.enum(['open', 'near_capacity', 'full', 'offline']).optional(),
});

const allocateSupplySchema = z.object({
  simulationId: z.string().trim().min(1).optional(),
  depotId: z.string().trim().min(1),
  targetShelterId: z.string().trim().min(1),
  foodUnits: z.number().int().min(0).default(0),
  waterUnits: z.number().int().min(0).default(0),
  medicalKits: z.number().int().min(0).default(0),
  generatorUnits: z.number().int().min(0).default(0),
});

const runCycleSchema = z.object({
  simulationId: z.string().trim().min(1).optional(),
});

export function createApiRouter(
  db: SqlDatabase,
  engine: SimulationEngine,
  sseHub: SseHub
): Router {
  const router = Router();

  // Dashboard
  router.get('/dashboard', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined;
      res.json(await getDashboardSnapshot(db, simId));
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Simulations
  router.get('/simulations', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const rows = await db
        .prepare('SELECT * FROM simulations ORDER BY created_at DESC')
        .all() as Array<Record<string, unknown>>;
      res.json({
        simulations: rows.map(mapSimulationRow),
        availablePresets: [
          { scenarioType: 'coastal_cyclone', label: 'Coastal Cyclone' },
          { scenarioType: 'urban_earthquake', label: 'Metro Earthquake & Grid Outage' },
          { scenarioType: 'flash_flood_valley', label: 'Flash Flood Valley' },
        ],
        isSimulated: true,
      });
    } catch (error) {
      next(safeWrap(error));
    }
  });

  router.post('/simulations', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(createSimulationSchema, req.body);
      const simulationId = await createSimulationFromScenario(db, body.scenarioType, body.name);
      const sim = await engine.getSimulation(simulationId);
      res.status(201).json({ simulation: sim, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/simulations/:id/control', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(controlSimulationSchema, req.body);
      if (body.action === 'set_speed' && !body.speedMultiplier) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'speedMultiplier (1, 2, or 5) is required for set_speed.');
      }
      const result = await engine.control(id, body.action, body.speedMultiplier);
      res.json({ ...result, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/simulations/:id/stress-test', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simulationId = String(req.params.id);
      await engine.getSimulation(simulationId); // verify exists
      const body = validateBody(stressTestSchema, req.body ?? {});

      const sectors = await db
        .prepare('SELECT id, code, grid_x, grid_y FROM sectors WHERE simulation_id = ? ORDER BY code ASC')
        .all(simulationId) as Array<{ id: string; code: string; grid_x: number; grid_y: number }>;

      const nowIso = new Date().toISOString();
      const createdIds: string[] = [];

      const categories = ['medical', 'rescue', 'fire', 'flood', 'supply'] as const;
      const severities = ['P1', 'P2', 'P1', 'P3'] as const;

      await db.transaction(async () => {
        for (let i = 0; i < body.count; i++) {
          const sec = sectors[i % sectors.length]!;
          const incId = `inc-stress-${Date.now().toString(36)}-${randomUUID().slice(0, 4)}`;
          const cat = categories[i % categories.length]!;
          const sev = severities[i % severities.length]!;
          const posX = 185 + sec.grid_x * 340;
          const posY = 100 + sec.grid_y * 165;

          await db.prepare(`
            INSERT INTO incidents (
              id, simulation_id, sector_id, title, description, category, severity,
              status, people_affected, vulnerable_affected, casualties_est, pos_x, pos_y, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)
          `).run(
            incId,
            simulationId,
            sec.id,
            `Simulated Stress Wave #${i + 1} (${sec.code})`,
            `Injected simulated ${cat} emergency surge in Sector ${sec.code}.`,
            cat,
            sev,
            35 + i * 12,
            10 + i * 5,
            sev === 'P1' ? 2 : 0,
            posX,
            posY,
            nowIso,
            nowIso
          );
          createdIds.push(incId);
        }

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, 'warn', 'simulator', ?, ?, 1, ?)
        `).run(
          `evt-stress-${randomUUID().slice(0, 8)}`,
          simulationId,
          `Stress-test injected ${createdIds.length} simulated emergency incident(s).`,
          JSON.stringify({ createdIncidentIds: createdIds }),
          nowIso
        );

      });

      const pipelineResult = await runOrchestrationPipeline(db, simulationId);
      const sim = await engine.getSimulation(simulationId);
      await saveAfterSnapshot(db, simulationId, sim.tickCount);

      sseHub.broadcast(simulationId, 'incident_created', { incidentIds: createdIds });
      if (pipelineResult.proposalsCreated.length > 0) {
        sseHub.broadcast(simulationId, 'proposals_created', {
          cycleId: pipelineResult.cycleId,
          count: pipelineResult.proposalsCreated.length,
        });
      }
      sseHub.broadcast(simulationId, 'agent_decisions', {
        cycleId: pipelineResult.cycleId,
        decisionsCount: pipelineResult.decisionsCount,
      });

      res.status(201).json({
        createdIncidentIds: createdIds,
        pipelineResult,
        isSimulated: true,
      });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Incidents
  router.get('/incidents', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const severityFilter = typeof req.query.severity === 'string' ? req.query.severity : undefined;

      const ctx = await loadMeshContext(db, simId, 'read-incidents');
      const filtered = ctx.incidents
        .filter((i) => (!statusFilter ? true : i.status === statusFilter))
        .filter((i) => (!severityFilter ? true : i.severity === severityFilter))
        .sort((a, b) => b.priorityScore - a.priorityScore);

      res.json({ simulationId: simId, incidents: filtered, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/incidents', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(createIncidentSchema, req.body);
      const simulationId = await resolveActiveSimulationId(db, body.simulationId);

      const sector = await db
        .prepare('SELECT id, code, grid_x, grid_y FROM sectors WHERE id = ? AND simulation_id = ?')
        .get(body.sectorId, simulationId) as
        | { id: string; code: string; grid_x: number; grid_y: number }
        | undefined;

      if (!sector) {
        throw new HttpError(404, 'NOT_FOUND', `Sector "${body.sectorId}" not found in simulation "${simulationId}".`);
      }
      if (body.vulnerableAffected > body.peopleAffected) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'vulnerableAffected cannot exceed peopleAffected.'
        );
      }

      const incidentId = `inc-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
      const nowIso = new Date().toISOString();
      const posX = 185 + sector.grid_x * 340;
      const posY = 100 + sector.grid_y * 165;

      await db.transaction(async () => {
        await db.prepare(`
          INSERT INTO incidents (
            id, simulation_id, sector_id, title, description, category, severity,
            status, people_affected, vulnerable_affected, casualties_est, pos_x, pos_y, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)
        `).run(
          incidentId,
          simulationId,
          sector.id,
          body.title,
          body.description,
          body.category,
          body.severity,
          body.peopleAffected,
          body.vulnerableAffected,
          body.casualtiesEst,
          posX,
          posY,
          nowIso,
          nowIso
        );

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, ?, 'incident', ?, ?, 1, ?)
        `).run(
          `evt-inc-${randomUUID().slice(0, 8)}`,
          simulationId,
          body.severity === 'P1' ? 'critical' : 'warn',
          `New ${body.severity} SOS incident reported in ${sector.code}: "${body.title}" [SIMULATED].`,
          JSON.stringify({ incidentId, sectorId: sector.id }),
          nowIso
        );
      });

      const pipelineResult = await runOrchestrationPipeline(db, simulationId);
      const sim = await engine.getSimulation(simulationId);
      await saveAfterSnapshot(db, simulationId, sim.tickCount);

      const ctx = await loadMeshContext(db, simulationId, 'read-created');
      const createdIncident = ctx.incidents.find((i) => i.id === incidentId);

      sseHub.broadcast(simulationId, 'incident_created', { incident: createdIncident });
      if (pipelineResult.proposalsCreated.length > 0) {
        sseHub.broadcast(simulationId, 'proposals_created', {
          cycleId: pipelineResult.cycleId,
          count: pipelineResult.proposalsCreated.length,
        });
      }
      sseHub.broadcast(simulationId, 'agent_decisions', {
        cycleId: pipelineResult.cycleId,
        decisionsCount: pipelineResult.decisionsCount,
      });

      res.status(201).json({
        incident: createdIncident,
        pipelineResult,
        isSimulated: true,
      });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.patch('/incidents/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(updateIncidentSchema, req.body);

      const existing = await db
        .prepare('SELECT * FROM incidents WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', `Incident "${id}" not found.`);
      }

      const nowIso = new Date().toISOString();
      const nextStatus = body.status ?? String(existing.status);
      const nextSeverity = body.severity ?? String(existing.severity);
      const nextDesc = body.description ?? String(existing.description);
      const resolvedAt =
        nextStatus === 'resolved' ? String(existing.resolved_at ?? nowIso) : null;

      await db.prepare(`
        UPDATE incidents
        SET status = ?, severity = ?, description = ?, resolved_at = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, nextSeverity, nextDesc, resolvedAt, nowIso, id);

      const simId = String(existing.simulation_id);
      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      const ctx = await loadMeshContext(db, simId, 'read-updated');
      const updated = ctx.incidents.find((i) => i.id === id);

      sseHub.broadcast(simId, 'incident_updated', { incident: updated });
      res.json({ incident: updated, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Proposals & Human Approval Gate
  router.get('/proposals', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const ctx = await loadMeshContext(db, simId, 'read-proposals');
      const proposals = ctx.existingProposals.filter((p) =>
        statusFilter ? p.status === statusFilter : true
      );
      res.json({ simulationId: simId, proposals, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/proposals/:id/approve', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(approveProposalSchema, req.body ?? {});
      const result = await approveDispatchProposal(db, id, body.reviewedBy);

      const propRow = await db
        .prepare('SELECT simulation_id FROM dispatch_proposals WHERE id = ?')
        .get(id) as { simulation_id: string };
      const simId = propRow.simulation_id;
      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      sseHub.broadcast(simId, 'proposal_approved', { ...result });
      sseHub.broadcast(simId, 'dispatch_created', { dispatchId: result.dispatchId });
      sseHub.broadcast(simId, 'vehicle_moved', { vehicleId: result.vehicleId, status: 'en_route' });

      res.json({ ...result, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/proposals/:id/reject', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(rejectProposalSchema, req.body);
      const result = await rejectDispatchProposal(db, id, body.reviewedBy, body.reason);

      const propRow = await db
        .prepare('SELECT simulation_id FROM dispatch_proposals WHERE id = ?')
        .get(id) as { simulation_id: string };
      const simId = propRow.simulation_id;

      let pipelineResult = null;
      if (body.rerunAgents) {
        pipelineResult = await runOrchestrationPipeline(db, simId);
        if (pipelineResult.proposalsCreated.length > 0) {
          sseHub.broadcast(simId, 'proposals_created', {
            cycleId: pipelineResult.cycleId,
            count: pipelineResult.proposalsCreated.length,
          });
        }
      }

      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);
      sseHub.broadcast(simId, 'proposal_rejected', { ...result });

      res.json({ ...result, pipelineResult, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Dispatches (including human manual dispatch override with full safety validation)
  router.get('/dispatches', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const rows = await db
        .prepare('SELECT * FROM dispatches WHERE simulation_id = ? ORDER BY created_at DESC')
        .all(simId) as Array<Record<string, unknown>>;

      const dispatches: DispatchRecord[] = rows.map((r) => ({
        id: String(r.id),
        simulationId: String(r.simulation_id),
        proposalId: r.proposal_id ? String(r.proposal_id) : null,
        incidentId: String(r.incident_id),
        vehicleId: String(r.vehicle_id),
        shelterId: r.shelter_id ? String(r.shelter_id) : null,
        route: parseJson<RoutePath>(String(r.route_json), {
          mode: 'ground',
          sectorIds: [],
          steps: [],
          totalTimeMin: 0,
          totalRiskScore: 0,
          isFeasible: false,
        }),
        etaMin: Number(r.eta_min),
        routeRiskScore: Number(r.route_risk_score),
        status: r.status as DispatchRecord['status'],
        approvedBy: String(r.approved_by),
        createdAt: String(r.created_at),
        completedAt: r.completed_at ? String(r.completed_at) : null,
      }));

      res.json({ simulationId: simId, dispatches, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/dispatches', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(manualDispatchSchema, req.body);
      const simId = await resolveActiveSimulationId(db, body.simulationId);
      const dispatchId = `dsp-man-${Date.now().toString(36)}-${randomUUID().slice(0, 4)}`;
      const nowIso = new Date().toISOString();
      const dispatch = await db.transaction(async () => {
        const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
        const vehicleRow = await db
          .prepare(`SELECT id, callsign, status FROM vehicles WHERE id = ? AND simulation_id = ?${lockSuffix}`)
          .get(body.vehicleId, simId) as { id: string; callsign: string; status: string } | undefined;
        if (!vehicleRow) throw new HttpError(404, 'NOT_FOUND', `Vehicle "${body.vehicleId}" not found.`);
        if (vehicleRow.status !== 'available') {
          throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Vehicle "${vehicleRow.callsign}" is not available.`);
        }

        const incidentRow = await db
          .prepare(`SELECT id, status FROM incidents WHERE id = ? AND simulation_id = ?${lockSuffix}`)
          .get(body.incidentId, simId) as { id: string; status: string } | undefined;
        if (!incidentRow) throw new HttpError(404, 'NOT_FOUND', `Incident "${body.incidentId}" not found.`);
        if (incidentRow.status === 'resolved' || incidentRow.status === 'dispatched' || incidentRow.status === 'in_progress') {
          throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Incident "${incidentRow.id}" is already resolved or dispatched.`);
        }

        if (body.shelterId) {
          const shelter = await db
            .prepare(`SELECT id, status, capacity_total, occupancy_current FROM shelters WHERE id = ? AND simulation_id = ?${lockSuffix}`)
            .get(body.shelterId, simId) as { id: string; status: string; capacity_total: number; occupancy_current: number } | undefined;
          if (!shelter || shelter.status === 'full' || shelter.status === 'offline' || shelter.occupancy_current >= shelter.capacity_total) {
            throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Target shelter "${body.shelterId}" is unavailable or full.`);
          }
        }

        let ctx = await loadMeshContext(db, simId, 'manual-dispatch');
        let incident = ctx.incidents.find((item) => item.id === body.incidentId)!;
        let vehicle = ctx.vehicles.find((item) => item.id === body.vehicleId)!;
        if (ctx.activeDispatchIncidentIds.has(incident.id)) {
          throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Incident "${incident.id}" is already dispatched.`);
        }
        let routeEval = evaluateRouteWithAlternative({
          fromSectorId: vehicle.currentSectorId,
          toSectorId: incident.sectorId,
          unitType: vehicle.unitType,
          sectors: ctx.sectors,
          roads: ctx.roads,
          weather: ctx.weather,
        });

        if (db.engine === 'postgres' && routeEval.safestRoute.steps.some((step) => step.roadSegmentId !== null)) {
          const roadIds = [...new Set(routeEval.safestRoute.steps.flatMap((step) => step.roadSegmentId ? [step.roadSegmentId] : []))].sort();
          await db.prepare(`SELECT id FROM road_segments WHERE id IN (${roadIds.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`).all(...roadIds);
          ctx = await loadMeshContext(db, simId, 'manual-dispatch-revalidated');
          incident = ctx.incidents.find((item) => item.id === body.incidentId)!;
          vehicle = ctx.vehicles.find((item) => item.id === body.vehicleId)!;
          routeEval = evaluateRouteWithAlternative({
            fromSectorId: vehicle.currentSectorId,
            toSectorId: incident.sectorId,
            unitType: vehicle.unitType,
            sectors: ctx.sectors,
            roads: ctx.roads,
            weather: ctx.weather,
          });
        }
        if (!routeEval.safestRoute.isFeasible) {
          throw new HttpError(409, 'ROUTE_BLOCKED', routeEval.safetyExplanation);
        }

        await db.prepare(`
          INSERT INTO dispatches (
            id, simulation_id, proposal_id, incident_id, vehicle_id, shelter_id,
            route_json, eta_min, route_risk_score, status, approved_by, created_at
          ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 'en_route', ?, ?)
        `).run(
          dispatchId,
          simId,
          incident.id,
          vehicle.id,
          body.shelterId ?? null,
          JSON.stringify(routeEval.safestRoute),
          routeEval.safestRoute.totalTimeMin,
          routeEval.safestRoute.totalRiskScore,
          body.approvedBy,
          nowIso
        );

        const vehicleUpdate = await db.prepare(`
          UPDATE vehicles SET status = 'en_route', assigned_incident_id = ?, route_json = ?, updated_at = ?
          WHERE id = ? AND status = 'available'
        `).run(incident.id, JSON.stringify(routeEval.safestRoute), nowIso, vehicle.id);
        if (Number(vehicleUpdate.changes) !== 1) {
          throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Vehicle "${vehicle.callsign}" is no longer available.`);
        }

        const incidentUpdate = await db.prepare(`
          UPDATE incidents SET status = 'dispatched', updated_at = ? WHERE id = ? AND status NOT IN ('resolved', 'dispatched', 'in_progress')
        `).run(nowIso, incident.id);
        if (Number(incidentUpdate.changes) !== 1) {
          throw new HttpError(409, 'RESOURCE_UNAVAILABLE', `Incident "${incident.id}" is no longer available.`);
        }

        await db.prepare(`
          UPDATE dispatch_proposals
          SET status = 'superseded'
          WHERE incident_id = ? AND status = 'pending_approval'
        `).run(incident.id);

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, 'info', 'human_override', ?, ?, 1, ?)
        `).run(
          `evt-man-${randomUUID().slice(0, 8)}`,
          simId,
          `Manual dispatch approved by ${body.approvedBy}: ${vehicle.callsign} -> "${incident.title}" (${routeEval.safestRoute.totalTimeMin} min) [SIMULATED].`,
          JSON.stringify({ dispatchId, incidentId: incident.id, vehicleId: vehicle.id }),
          nowIso
        );
        return { routeEval, vehicle };
      });

      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      sseHub.broadcast(simId, 'dispatch_created', { dispatchId, manual: true });
      sseHub.broadcast(simId, 'vehicle_moved', { vehicleId: dispatch.vehicle.id, status: 'en_route' });

      res.status(201).json({
        dispatchId,
        route: dispatch.routeEval.safestRoute,
        safetyExplanation: dispatch.routeEval.safetyExplanation,
        isSimulated: true,
      });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Vehicles
  router.get('/vehicles', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const ctx = await loadMeshContext(db, simId, 'read-vehicles');
      res.json({ simulationId: simId, vehicles: ctx.vehicles, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Roads
  router.get('/roads', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const ctx = await loadMeshContext(db, simId, 'read-roads');
      res.json({ simulationId: simId, roads: ctx.roads, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.patch('/roads/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(updateRoadSchema, req.body);

      const nowIso = new Date().toISOString();
      const { simId } = await db.transaction(async () => {
        const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
        const existing = await db
          .prepare(`SELECT * FROM road_segments WHERE id = ?${lockSuffix}`)
          .get(id) as Record<string, unknown> | undefined;
        if (!existing) {
          throw new HttpError(404, 'NOT_FOUND', `Road segment "${id}" not found.`);
        }

        const nextFlood =
          body.floodSeverity ??
          (body.condition === 'flooded' ? Math.max(0.7, Number(existing.flood_severity)) : body.condition === 'clear' ? 0.05 : Number(existing.flood_severity));
        const nextRisk =
          body.envRisk ??
          (body.condition === 'blocked' ? 0.95 : body.condition === 'clear' ? 0.1 : Number(existing.env_risk));
        const nextReason =
          body.blockageReason !== undefined
            ? body.blockageReason
            : body.condition === 'blocked'
              ? 'Road closed by simulated hazard / operator override'
              : body.condition === 'clear'
                ? null
                : (existing.blockage_reason as string | null);

        await db.prepare(`
          UPDATE road_segments
          SET condition = ?, flood_severity = ?, env_risk = ?, blockage_reason = ?, updated_at = ?
          WHERE id = ?
        `).run(body.condition, nextFlood, nextRisk, nextReason, nowIso, id);

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, ?, 'road', ?, ?, 1, ?)
        `).run(
          `evt-rd-${randomUUID().slice(0, 8)}`,
          String(existing.simulation_id),
          body.condition === 'blocked' ? 'critical' : 'info',
          `Road "${String(existing.name)}" set to ${body.condition.toUpperCase()} [SIMULATED].`,
          JSON.stringify({ roadId: id, condition: body.condition }),
          nowIso
        );
        return { simId: String(existing.simulation_id) };
      });

      const pipelineResult = await runOrchestrationPipeline(db, simId);
      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      const ctx = await loadMeshContext(db, simId, 'read-road');
      const road = ctx.roads.find((r) => r.id === id);

      sseHub.broadcast(simId, 'road_changed', { road });
      if (pipelineResult.proposalsCreated.length > 0 || pipelineResult.expiredProposalIds.length > 0) {
        sseHub.broadcast(simId, 'proposals_created', {
          cycleId: pipelineResult.cycleId,
          count: pipelineResult.proposalsCreated.length,
          expiredProposalIds: pipelineResult.expiredProposalIds,
        });
      }

      res.json({ road, pipelineResult, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Weather
  router.get('/weather', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const ctx = await loadMeshContext(db, simId, 'read-weather');
      res.json({ simulationId: simId, weather: ctx.weather, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/weather/override', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(weatherOverrideSchema, req.body);
      const simId = await resolveActiveSimulationId(db, body.simulationId);

      const wx = await db
        .prepare('SELECT id FROM weather_snapshots WHERE simulation_id = ? AND sector_id = ?')
        .get(simId, body.sectorId) as { id: string } | undefined;

      if (!wx) {
        throw new HttpError(404, 'NOT_FOUND', `Weather snapshot for sector "${body.sectorId}" not found.`);
      }

      const severityIndex = Math.min(
        1,
        Math.round(
          (0.35 * Math.min(1, body.windKph / 120) +
            0.30 * Math.min(1, body.floodDepthM / 1.5) +
            0.20 * Math.min(1, body.rainfallMmHr / 80) +
            0.15 * Math.max(0, 1 - body.visibilityKm / 10)) *
            1000
        ) / 1000
      );

      const nowIso = new Date().toISOString();
      await db.transaction(async () => {
        await db.prepare(`
          UPDATE weather_snapshots
          SET condition = ?, wind_kph = ?, rainfall_mm_hr = ?, flood_depth_m = ?,
              visibility_km = ?, severity_index = ?, recorded_at = ?
          WHERE id = ?
        `).run(
          body.condition,
          body.windKph,
          body.rainfallMmHr,
          body.floodDepthM,
          body.visibilityKm,
          severityIndex,
          nowIso,
          wx.id
        );

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, 'warn', 'weather', ?, ?, 1, ?)
        `).run(
          `evt-wx-${randomUUID().slice(0, 8)}`,
          simId,
          `Simulated weather override in ${body.sectorId}: ${body.condition} (wind ${body.windKph} km/h, flood ${body.floodDepthM} m) [SIMULATED].`,
          JSON.stringify({ sectorId: body.sectorId, severityIndex }),
          nowIso
        );
      });

      const pipelineResult = await runOrchestrationPipeline(db, simId);
      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      const ctx = await loadMeshContext(db, simId, 'read-weather-updated');
      const updatedWeather = ctx.weather.find((w) => w.sectorId === body.sectorId);
      const updatedSector = ctx.sectors.find((s) => s.id === body.sectorId);

      sseHub.broadcast(simId, 'weather_changed', { weather: updatedWeather });
      sseHub.broadcast(simId, 'hazard_changed', { sector: updatedSector });
      sseHub.broadcast(simId, 'agent_decisions', {
        cycleId: pipelineResult.cycleId,
        decisionsCount: pipelineResult.decisionsCount,
      });

      res.json({
        weather: updatedWeather,
        sector: updatedSector,
        pipelineResult,
        isSimulated: true,
      });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Shelters & Supplies
  router.get('/shelters', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const ctx = await loadMeshContext(db, simId, 'read-shelters');
      res.json({ simulationId: simId, shelters: ctx.shelters, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.patch('/shelters/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = validateBody(updateShelterSchema, req.body);

      const existing = await db
        .prepare('SELECT * FROM shelters WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', `Shelter "${id}" not found.`);
      }

      const cap = Number(existing.capacity_total);
      const nextOcc = body.occupancyCurrent ?? Number(existing.occupancy_current);
      if (nextOcc > cap) {
        throw new HttpError(400, 'VALIDATION_ERROR', `occupancyCurrent (${nextOcc}) cannot exceed capacityTotal (${cap}).`);
      }

      const medTotal = Number(existing.medical_beds_total);
      const nextMedUsed = body.medicalBedsUsed ?? Number(existing.medical_beds_used);
      if (nextMedUsed > medTotal) {
        throw new HttpError(400, 'VALIDATION_ERROR', `medicalBedsUsed (${nextMedUsed}) cannot exceed medicalBedsTotal (${medTotal}).`);
      }

      const nextWater = body.waterPct ?? Number(existing.water_pct);
      const nextPower = body.powerPct ?? Number(existing.power_pct);
      const derivedStatus =
        body.status ??
        (String(existing.status) === 'offline'
          ? 'offline'
          : nextOcc >= cap
            ? 'full'
            : nextOcc / cap >= 0.85
              ? 'near_capacity'
              : 'open');

      const nowIso = new Date().toISOString();
      await db.prepare(`
        UPDATE shelters
        SET occupancy_current = ?, medical_beds_used = ?, water_pct = ?, power_pct = ?, status = ?, updated_at = ?
        WHERE id = ?
      `).run(nextOcc, nextMedUsed, nextWater, nextPower, derivedStatus, nowIso, id);

      const simId = String(existing.simulation_id);
      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      const ctx = await loadMeshContext(db, simId, 'read-shelter');
      const shelter = ctx.shelters.find((s) => s.id === id);

      sseHub.broadcast(simId, 'shelter_updated', { shelter });
      res.json({ shelter, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.get('/supplies', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const ctx = await loadMeshContext(db, simId, 'read-supplies');
      res.json({ simulationId: simId, depots: ctx.depots, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/supplies/allocate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(allocateSupplySchema, req.body);
      const simId = await resolveActiveSimulationId(db, body.simulationId);

      if (body.foodUnits + body.waterUnits + body.medicalKits + body.generatorUnits === 0) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'At least one supply quantity must be greater than zero.');
      }

      const nowIso = new Date().toISOString();

      await db.transaction(async () => {
        const lockSuffix = db.engine === 'postgres' ? ' FOR UPDATE' : '';
        const depot = await db
          .prepare(`SELECT * FROM supply_depots WHERE id = ? AND simulation_id = ?${lockSuffix}`)
          .get(body.depotId, simId) as Record<string, unknown> | undefined;
        if (!depot) {
          throw new HttpError(404, 'NOT_FOUND', `Supply depot "${body.depotId}" not found.`);
        }

        const shelter = await db
          .prepare(`SELECT * FROM shelters WHERE id = ? AND simulation_id = ?${lockSuffix}`)
          .get(body.targetShelterId, simId) as Record<string, unknown> | undefined;
        if (!shelter) {
          throw new HttpError(404, 'NOT_FOUND', `Target shelter "${body.targetShelterId}" not found.`);
        }

        if (
          Number(depot.food_units) < body.foodUnits ||
          Number(depot.water_units) < body.waterUnits ||
          Number(depot.medical_kits) < body.medicalKits ||
          Number(depot.generator_units) < body.generatorUnits
        ) {
          throw new HttpError(409, 'INSUFFICIENT_STOCK', `Depot "${String(depot.name)}" has insufficient supply inventory.`);
        }

        await db.prepare(`
          UPDATE supply_depots
          SET food_units = food_units - ?,
              water_units = water_units - ?,
              medical_kits = medical_kits - ?,
              generator_units = generator_units - ?,
              updated_at = ?
          WHERE id = ?
        `).run(body.foodUnits, body.waterUnits, body.medicalKits, body.generatorUnits, nowIso, body.depotId);

        const nextWaterPct = Math.min(100, Number(shelter.water_pct) + Math.round(body.waterUnits / 25));
        const nextPowerPct = Math.min(100, Number(shelter.power_pct) + body.generatorUnits * 20);

        await db.prepare(`
          UPDATE shelters SET water_pct = ?, power_pct = ?, updated_at = ? WHERE id = ?
        `).run(nextWaterPct, nextPowerPct, nowIso, body.targetShelterId);

        await db.prepare(`
          INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at)
          VALUES (?, ?, 'info', 'supply', ?, ?, 1, ?)
        `).run(
          `evt-sup-${randomUUID().slice(0, 8)}`,
          simId,
          `Allocated supplies from ${String(depot.name)} to ${String(shelter.name)} [SIMULATED].`,
          JSON.stringify(body),
          nowIso
        );

      });

      const ctx = await loadMeshContext(db, simId, 'read-allocated');
      const updatedDepot = ctx.depots.find((d) => d.id === body.depotId);
      const updatedShelter = ctx.shelters.find((s) => s.id === body.targetShelterId);

      sseHub.broadcast(simId, 'supply_allocated', { depot: updatedDepot, shelter: updatedShelter });
      sseHub.broadcast(simId, 'shelter_updated', { shelter: updatedShelter });

      res.json({ depot: updatedDepot, shelter: updatedShelter, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Agents & Action Plans
  router.get('/agents/decisions', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const agentName = typeof req.query.agentName === 'string' ? req.query.agentName : undefined;
      const limit = parseLimit(req.query.limit, 50, 200);

      const rows = await (
        agentName
          ? db
              .prepare(
                'SELECT * FROM agent_decisions WHERE simulation_id = ? AND agent_name = ? ORDER BY created_at DESC, stage_order ASC LIMIT ?'
              )
              .all(simId, agentName, limit)
          : db
              .prepare(
                'SELECT * FROM agent_decisions WHERE simulation_id = ? ORDER BY created_at DESC, stage_order ASC LIMIT ?'
              )
              .all(simId, limit)
      ) as Array<Record<string, unknown>>;

      const decisions: AgentDecisionRecord[] = rows.map((r) => ({
        id: String(r.id),
        simulationId: String(r.simulation_id),
        cycleId: String(r.cycle_id),
        agentName: r.agent_name as AgentDecisionRecord['agentName'],
        stageOrder: Number(r.stage_order),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        decisionSummary: String(r.decision_summary),
        rationale: String(r.rationale),
        confidence: Number(r.confidence),
        inputsJson: parseJson<Record<string, unknown>>(String(r.inputs_json), {}),
        outputsJson: parseJson<Record<string, unknown>>(String(r.outputs_json), {}),
        isSimulated: Number(r.is_simulated) === 1,
        createdAt: String(r.created_at),
      }));

      res.json({ simulationId: simId, decisions, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.get('/agents/action-plans', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const limit = parseLimit(req.query.limit, 20, 100);
      const rows = await db
        .prepare('SELECT * FROM action_plans WHERE simulation_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(simId, limit) as Array<Record<string, unknown>>;

      const actionPlans: ActionPlanRecord[] = rows.map((r) => ({
        id: String(r.id),
        simulationId: String(r.simulation_id),
        cycleId: String(r.cycle_id),
        summary: String(r.summary),
        conflictsDetectedCount: Number(r.conflicts_detected_count),
        conflictsResolved: parseJson<ConflictResolutionItem[]>(
          String(r.conflicts_resolved_json),
          []
        ),
        proposalsCreatedCount: Number(r.proposals_created_count),
        isSimulated: Number(r.is_simulated) === 1,
        createdAt: String(r.created_at),
      }));

      res.json({ simulationId: simId, actionPlans, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  router.post('/agents/run-cycle', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = validateBody(runCycleSchema, req.body ?? {});
      const simId = await resolveActiveSimulationId(db, body.simulationId);
      const result = await runOrchestrationPipeline(db, simId);

      const sim = await engine.getSimulation(simId);
      await saveAfterSnapshot(db, simId, sim.tickCount);

      if (result.proposalsCreated.length > 0) {
        sseHub.broadcast(simId, 'proposals_created', {
          cycleId: result.cycleId,
          count: result.proposalsCreated.length,
        });
      }
      sseHub.broadcast(simId, 'agent_decisions', {
        cycleId: result.cycleId,
        decisionsCount: result.decisionsCount,
        actionPlan: result.actionPlan,
      });

      res.json(result);
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Analytics Comparison
  router.get('/analytics/comparison', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      res.json(await getAnalyticsComparison(db, simId));
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // Events
  router.get('/events', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const simId = await resolveActiveSimulationId(
        db,
        typeof req.query.simulationId === 'string' ? req.query.simulationId : undefined
      );
      const level = typeof req.query.level === 'string' ? req.query.level : undefined;
      const limit = parseLimit(req.query.limit, 50, 200);

      const rows = await (
        level
          ? db
              .prepare(
                'SELECT * FROM event_logs WHERE simulation_id = ? AND level = ? ORDER BY created_at DESC LIMIT ?'
              )
              .all(simId, level, limit)
          : db
              .prepare('SELECT * FROM event_logs WHERE simulation_id = ? ORDER BY created_at DESC LIMIT ?')
              .all(simId, limit)
      ) as Array<Record<string, unknown>>;

      const events: EventLogRecord[] = rows.map((r) => ({
        id: String(r.id),
        simulationId: String(r.simulation_id),
        level: r.level as EventLogRecord['level'],
        category: String(r.category),
        message: String(r.message),
        metadataJson: parseJson<Record<string, unknown>>(String(r.metadata_json), {}),
        isSimulated: Number(r.is_simulated) === 1,
        createdAt: String(r.created_at),
      }));

      res.json({ simulationId: simId, events, isSimulated: true });
    } catch (err) {
      next(safeWrap(err));
    }
  });

  // SSE Live Stream
  router.get('/stream', (req: Request, res: Response) => {
    const simId = typeof req.query.simulationId === 'string' ? req.query.simulationId : null;
    const unsubscribe = sseHub.subscribe(res, simId);
    req.on('close', unsubscribe);
    req.on('error', unsubscribe);
  });

  return router;
}

function safeWrap(err: unknown): unknown {
  try {
    handleNotFoundOrThrow(err);
  } catch (mapped) {
    return mapped;
  }
}

export { HttpError };
