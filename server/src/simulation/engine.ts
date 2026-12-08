import type { SqlDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';
import type { RoutePath, SimulationRecord, SimulationStatus } from '@reliefmesh/shared';
import { runOrchestrationPipeline } from '../agents/pipeline.js';
import { saveAfterSnapshot } from '../services/analyticsService.js';
import type { SseHub } from '../services/sseHub.js';
import { resetSimulationScenario } from './scenarios.js';

export type SimulationControlAction =
  | 'start'
  | 'pause'
  | 'resume'
  | 'step'
  | 'reset'
  | 'set_speed';

export function computeSimulatedTimeIso(createdAt: string, tickCount: number): string {
  const normalized = createdAt.includes('T') ? createdAt : createdAt.replace(' ', 'T');
  const timestamp = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(normalized)
    ? normalized
    : `${normalized}Z`;
  const baseMs = Date.parse(timestamp);
  const startMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  // Each simulated tick advances the disaster clock by 2 simulated minutes
  return new Date(startMs + tickCount * 120_000).toISOString();
}

export function mapSimulationRow(row: Record<string, unknown>): SimulationRecord {
  const tickCount = Number(row.tick_count);
  const createdAt = String(row.created_at);
  return {
    id: String(row.id),
    name: String(row.name),
    scenarioType: row.scenario_type as SimulationRecord['scenarioType'],
    status: row.status as SimulationStatus,
    tickCount,
    speedMultiplier: Number(row.speed_multiplier) as 1 | 2 | 5,
    simulatedTimeIso: computeSimulatedTimeIso(createdAt, tickCount),
    baselineCapturedAt: row.baseline_captured_at ? String(row.baseline_captured_at) : null,
    createdAt,
    updatedAt: String(row.updated_at),
  };
}

export class SimulationEngine {
  private timers = new Map<string, NodeJS.Timeout>();
  private runningTicks = new Set<string>();

  constructor(
    private readonly db: SqlDatabase,
    private readonly sseHub?: SseHub,
    private readonly baseIntervalMs = 2000
  ) {}

  async getSimulation(simulationId: string): Promise<SimulationRecord> {
    const row = await this.db
      .prepare('SELECT * FROM simulations WHERE id = ?')
      .get(simulationId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new Error(`Simulation "${simulationId}" not found.`);
    }
    return mapSimulationRow(row);
  }

  async control(
    simulationId: string,
    action: SimulationControlAction,
    speedMultiplier?: 1 | 2 | 5
  ): Promise<{ simulation: SimulationRecord; tickResult?: Awaited<ReturnType<SimulationEngine['stepSimulation']>> }> {
    const current = await this.getSimulation(simulationId);

    if (action === 'start' || action === 'resume') {
      const speed = speedMultiplier ?? current.speedMultiplier;
      await this.db
        .prepare("UPDATE simulations SET status = 'running', speed_multiplier = ?, updated_at = datetime('now') WHERE id = ?")
        .run(speed, simulationId);

      this.startTimer(simulationId, speed);
      const updated = await this.getSimulation(simulationId);
      this.sseHub?.broadcast(simulationId, 'simulation_status', {
        status: updated.status,
        tickCount: updated.tickCount,
        speedMultiplier: updated.speedMultiplier,
        simulatedTimeIso: updated.simulatedTimeIso,
      });
      return { simulation: updated };
    }

    if (action === 'pause') {
      this.stopTimer(simulationId);
      await this.db
        .prepare("UPDATE simulations SET status = 'paused', updated_at = datetime('now') WHERE id = ?")
        .run(simulationId);

      const updated = await this.getSimulation(simulationId);
      this.sseHub?.broadcast(simulationId, 'simulation_status', {
        status: updated.status,
        tickCount: updated.tickCount,
        speedMultiplier: updated.speedMultiplier,
        simulatedTimeIso: updated.simulatedTimeIso,
      });
      return { simulation: updated };
    }

    if (action === 'set_speed') {
      const speed = speedMultiplier ?? current.speedMultiplier;
      await this.db
        .prepare("UPDATE simulations SET speed_multiplier = ?, updated_at = datetime('now') WHERE id = ?")
        .run(speed, simulationId);

      if (current.status === 'running') {
        this.startTimer(simulationId, speed);
      }
      const updated = await this.getSimulation(simulationId);
      this.sseHub?.broadcast(simulationId, 'simulation_status', {
        status: updated.status,
        tickCount: updated.tickCount,
        speedMultiplier: updated.speedMultiplier,
        simulatedTimeIso: updated.simulatedTimeIso,
      });
      return { simulation: updated };
    }

    if (action === 'step') {
      const tickResult = await this.stepSimulation(simulationId);
      return { simulation: await this.getSimulation(simulationId), tickResult };
    }

    if (action === 'reset') {
      this.stopTimer(simulationId);
      await resetSimulationScenario(this.db, simulationId);
      const updated = await this.getSimulation(simulationId);
      this.sseHub?.broadcast(simulationId, 'simulation_status', {
        status: updated.status,
        tickCount: updated.tickCount,
        speedMultiplier: updated.speedMultiplier,
        simulatedTimeIso: updated.simulatedTimeIso,
        reset: true,
      });
      return { simulation: updated };
    }

    throw new Error(`Unsupported control action: ${String(action)}`);
  }

  async stepSimulation(simulationId: string): Promise<{
    tickCount: number;
    simulatedTimeIso: string;
    vehiclesMoved: number;
    dispatchesCompleted: number;
    pipelineTriggered: boolean;
    proposalsCreatedCount: number;
  }> {
    const nowIso = new Date().toISOString();
    let nextTick = 0;

    let vehiclesMoved = 0;
    let dispatchesCompleted = 0;
    let hazardChanged = false;
    let roadChanged = false;
    let weatherChanged = false;
    let shelterChanged = false;

    await this.db.transaction(async () => {
      const lockSuffix = this.db.engine === 'postgres' ? ' FOR UPDATE' : '';
      const simRow = await this.db
        .prepare(`SELECT tick_count FROM simulations WHERE id = ?${lockSuffix}`)
        .get(simulationId) as { tick_count: number | string } | undefined;
      if (!simRow) throw new Error(`Simulation "${simulationId}" not found.`);
      nextTick = Number(simRow.tick_count) + 1;
      await this.db
        .prepare('UPDATE simulations SET tick_count = ?, updated_at = ? WHERE id = ?')
        .run(nextTick, nowIso, simulationId);

      // 1. Evolve simulated weather gently using deterministic oscillation
      const weatherRows = await this.db
        .prepare('SELECT * FROM weather_snapshots WHERE simulation_id = ?')
        .all(simulationId) as Array<Record<string, unknown>>;

      for (let i = 0; i < weatherRows.length; i++) {
        const w = weatherRows[i]!;
        const wave = Math.sin((nextTick + i) * 0.65);
        const nextWind = Math.max(8, Math.round((Number(w.wind_kph) + wave * 2.5) * 10) / 10);
        const nextRain = Math.max(0, Math.round((Number(w.rainfall_mm_hr) + wave * 1.8) * 10) / 10);
        const nextFlood = Math.max(0, Math.round((Number(w.flood_depth_m) + wave * 0.04) * 100) / 100);
        const nextIndex = Math.max(
          0.05,
          Math.min(1, Math.round((Number(w.severity_index) + wave * 0.02) * 1000) / 1000)
        );

        if (nextWind !== Number(w.wind_kph) || nextFlood !== Number(w.flood_depth_m)) {
          weatherChanged = true;
          await this.db
            .prepare(
              'UPDATE weather_snapshots SET wind_kph = ?, rainfall_mm_hr = ?, flood_depth_m = ?, severity_index = ?, recorded_at = ? WHERE id = ?'
            )
            .run(nextWind, nextRain, nextFlood, nextIndex, nowIso, String(w.id));
        }
      }

      // 2. Advance active dispatches & vehicle positions
      const activeDispatches = await this.db
        .prepare("SELECT * FROM dispatches WHERE simulation_id = ? AND status IN ('en_route', 'arrived')")
        .all(simulationId) as Array<Record<string, unknown>>;

      for (const dsp of activeDispatches) {
        const dispatchId = String(dsp.id);
        const vehicleId = String(dsp.vehicle_id);
        const incidentId = String(dsp.incident_id);
        const shelterId = dsp.shelter_id ? String(dsp.shelter_id) : null;

        const vehicle = await this.db
          .prepare('SELECT * FROM vehicles WHERE id = ?')
          .get(vehicleId) as Record<string, unknown> | undefined;
        const incident = await this.db
          .prepare('SELECT * FROM incidents WHERE id = ?')
          .get(incidentId) as Record<string, unknown> | undefined;

        if (!vehicle || !incident) continue;

        if (dsp.status === 'en_route') {
          const prevEta = Number(dsp.eta_min);
          const nextEta = Math.max(0, Math.round((prevEta - 2.5) * 10) / 10);
          const route = JSON.parse(String(dsp.route_json)) as RoutePath;
          const totalPlanned = Math.max(2.5, route.totalTimeMin || prevEta || 2.5);
          const progress = Math.min(1, Math.max(0.15, (totalPlanned - nextEta) / totalPlanned));

          const targetX = Number(incident.pos_x);
          const targetY = Number(incident.pos_y);
          const curX = Number(vehicle.pos_x);
          const curY = Number(vehicle.pos_y);
          const nextX = Math.round((curX + (targetX - curX) * Math.min(1, progress)) * 10) / 10;
          const nextY = Math.round((curY + (targetY - curY) * Math.min(1, progress)) * 10) / 10;
          const nextFuel = Math.max(5, Math.round((Number(vehicle.fuel_pct) - 1.2) * 10) / 10);

          const sectorCount = route.sectorIds.length;
          const sectorIdx =
            sectorCount > 0
              ? Math.min(sectorCount - 1, Math.floor(progress * (sectorCount - 1)))
              : 0;
          const nextSectorId = route.sectorIds[sectorIdx] ?? String(vehicle.current_sector_id);

          vehiclesMoved++;

          if (nextEta <= 0) {
            await this.db
              .prepare("UPDATE dispatches SET status = 'arrived', eta_min = 0 WHERE id = ?")
              .run(dispatchId);
            await this.db
              .prepare(
                "UPDATE vehicles SET status = 'on_scene', current_sector_id = ?, pos_x = ?, pos_y = ?, fuel_pct = ?, updated_at = ? WHERE id = ?"
              )
              .run(String(incident.sector_id), targetX, targetY, nextFuel, nowIso, vehicleId);
            await this.db
              .prepare("UPDATE incidents SET status = 'in_progress', updated_at = ? WHERE id = ?")
              .run(nowIso, incidentId);
          } else {
            await this.db.prepare('UPDATE dispatches SET eta_min = ? WHERE id = ?').run(nextEta, dispatchId);
            await this.db
              .prepare(
                'UPDATE vehicles SET current_sector_id = ?, pos_x = ?, pos_y = ?, fuel_pct = ?, updated_at = ? WHERE id = ?'
              )
              .run(nextSectorId, nextX, nextY, nextFuel, nowIso, vehicleId);
          }
        } else if (dsp.status === 'arrived') {
          // On-scene intervention completes in 1 tick -> resolve incident, transfer evacuees if shelter assigned, free vehicle
          dispatchesCompleted++;
          await this.db
            .prepare("UPDATE dispatches SET status = 'completed', completed_at = ? WHERE id = ?")
            .run(nowIso, dispatchId);

          await this.db
            .prepare("UPDATE incidents SET status = 'resolved', resolved_at = ?, updated_at = ? WHERE id = ?")
            .run(nowIso, nowIso, incidentId);

          let finalSectorId = String(incident.sector_id);
          let finalX = Number(incident.pos_x);
          let finalY = Number(incident.pos_y);

          if (shelterId) {
            const shelter = await this.db
              .prepare('SELECT * FROM shelters WHERE id = ?')
              .get(shelterId) as Record<string, unknown> | undefined;

            if (shelter && shelter.status !== 'offline') {
              const capacity = Number(shelter.capacity_total);
              const curOcc = Number(shelter.occupancy_current);
              const evacuees = Math.min(
                Number(vehicle.capacity),
                Number(incident.people_affected),
                Math.max(0, capacity - curOcc)
              );
              const newOcc = curOcc + evacuees;
              const medAdd =
                incident.category === 'medical' || Number(incident.casualties_est) > 0
                  ? Math.min(
                      Math.max(1, Number(incident.casualties_est)),
                      Math.max(0, Number(shelter.medical_beds_total) - Number(shelter.medical_beds_used))
                    )
                  : 0;
              const newBedsUsed = Number(shelter.medical_beds_used) + medAdd;
              const nextStatus =
                newOcc >= capacity ? 'full' : newOcc / capacity >= 0.85 ? 'near_capacity' : 'open';

              await this.db
                .prepare(
                  'UPDATE shelters SET occupancy_current = ?, medical_beds_used = ?, status = ?, updated_at = ? WHERE id = ?'
                )
                .run(newOcc, newBedsUsed, nextStatus, nowIso, shelterId);

              shelterChanged = true;
              finalSectorId = String(shelter.sector_id);
              finalX = Number(shelter.pos_x);
              finalY = Number(shelter.pos_y);
            }
          }

          await this.db
            .prepare(
              "UPDATE vehicles SET status = 'available', current_sector_id = ?, pos_x = ?, pos_y = ?, assigned_incident_id = NULL, route_json = NULL, updated_at = ? WHERE id = ?"
            )
            .run(finalSectorId, finalX, finalY, nowIso, vehicleId);

          await this.db
            .prepare(
              'INSERT INTO event_logs (id, simulation_id, level, category, message, metadata_json, is_simulated, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
            )
            .run(
              `evt-comp-${randomUUID().slice(0, 8)}`,
              simulationId,
              'info',
              'dispatch',
              `Unit ${String(vehicle.callsign)} completed response for "${String(incident.title)}" [SIMULATED].`,
              JSON.stringify({ dispatchId, incidentId, vehicleId, shelterId }),
              nowIso
            );
        }
      }

      // 3. Gradual shelter reserve consumption
      const shelters = await this.db
        .prepare("SELECT id, water_pct, power_pct, occupancy_current FROM shelters WHERE simulation_id = ? AND status != 'offline'")
        .all(simulationId) as Array<{ id: string; water_pct: number; power_pct: number; occupancy_current: number }>;

      for (const sh of shelters) {
        if (sh.occupancy_current <= 0) continue;
        const nextWater = Math.max(0, Math.round((sh.water_pct - 0.4) * 10) / 10);
        const nextPower = Math.max(0, Math.round((sh.power_pct - 0.3) * 10) / 10);
        if (nextWater !== sh.water_pct || nextPower !== sh.power_pct) {
          await this.db
            .prepare('UPDATE shelters SET water_pct = ?, power_pct = ?, updated_at = ? WHERE id = ?')
            .run(nextWater, nextPower, nowIso, sh.id);
        }
      }

    });

    // 4. Assess whether orchestration pipeline should run
    const needsTriageOrProposal = Number(
      (
        await this.db
          .prepare(
            "SELECT COUNT(*) AS count FROM incidents WHERE simulation_id = ? AND status IN ('open', 'triaged')"
          )
          .get(simulationId) as { count: number }
      ).count
    );

    let pipelineTriggered = false;
    let proposalsCreatedCount = 0;

    if (needsTriageOrProposal > 0 || dispatchesCompleted > 0 || nextTick % 3 === 0) {
      const pipelineResult = await runOrchestrationPipeline(this.db, simulationId);
      pipelineTriggered = true;
      proposalsCreatedCount = pipelineResult.proposalsCreated.length;
      if (proposalsCreatedCount > 0) {
        this.sseHub?.broadcast(simulationId, 'proposals_created', {
          cycleId: pipelineResult.cycleId,
          count: proposalsCreatedCount,
          proposals: pipelineResult.proposalsCreated,
        });
      }
      this.sseHub?.broadcast(simulationId, 'agent_decisions', {
        cycleId: pipelineResult.cycleId,
        decisionsCount: pipelineResult.decisionsCount,
        actionPlan: pipelineResult.actionPlan,
      });
    }

    // 5. Update after_current intervention snapshot from real DB state
    await saveAfterSnapshot(this.db, simulationId, nextTick);

    const updatedSim = await this.getSimulation(simulationId);

    if (weatherChanged) {
      this.sseHub?.broadcast(simulationId, 'weather_changed', { tickCount: nextTick });
    }
    if (hazardChanged) {
      this.sseHub?.broadcast(simulationId, 'hazard_changed', { tickCount: nextTick });
    }
    if (roadChanged) {
      this.sseHub?.broadcast(simulationId, 'road_changed', { tickCount: nextTick });
    }
    if (vehiclesMoved > 0) {
      this.sseHub?.broadcast(simulationId, 'vehicle_moved', { tickCount: nextTick, vehiclesMoved });
    }
    if (dispatchesCompleted > 0) {
      this.sseHub?.broadcast(simulationId, 'dispatch_completed', {
        tickCount: nextTick,
        dispatchesCompleted,
      });
      this.sseHub?.broadcast(simulationId, 'incident_updated', { tickCount: nextTick });
    }
    if (shelterChanged) {
      this.sseHub?.broadcast(simulationId, 'shelter_updated', { tickCount: nextTick });
    }

    this.sseHub?.broadcast(simulationId, 'simulation_tick', {
      tickCount: updatedSim.tickCount,
      simulatedTimeIso: updatedSim.simulatedTimeIso,
      status: updatedSim.status,
      vehiclesMoved,
      dispatchesCompleted,
      pipelineTriggered,
      proposalsCreatedCount,
    });

    return {
      tickCount: updatedSim.tickCount,
      simulatedTimeIso: updatedSim.simulatedTimeIso,
      vehiclesMoved,
      dispatchesCompleted,
      pipelineTriggered,
      proposalsCreatedCount,
    };
  }

  stopAll(): void {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
  }

  private startTimer(simulationId: string, speedMultiplier: 1 | 2 | 5): void {
    this.stopTimer(simulationId);
    const intervalMs = Math.max(20, Math.round(this.baseIntervalMs / speedMultiplier));
    const timer = setInterval(() => {
      if (this.runningTicks.has(simulationId)) return;
      this.runningTicks.add(simulationId);
      void this.stepSimulation(simulationId)
        .catch((err) => {
          console.error(`[SimulationEngine] tick error for ${simulationId}:`, err);
          this.stopTimer(simulationId);
        })
        .finally(() => this.runningTicks.delete(simulationId));
    }, intervalMs);
    this.timers.set(simulationId, timer);
  }

  private stopTimer(simulationId: string): void {
    const existing = this.timers.get(simulationId);
    if (existing) {
      clearInterval(existing);
      this.timers.delete(simulationId);
    }
  }
}
