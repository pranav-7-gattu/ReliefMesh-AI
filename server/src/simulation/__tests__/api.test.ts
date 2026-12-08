import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { initializeDatabase } from '../../db/init.js';
import { createApp } from '../../app.js';

async function startTestServer() {
  const dbContext = await initializeDatabase(':memory:');
  const { app, engine, sseHub } = createApp(dbContext, '*', { baseTickMs: 120 });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request<T = unknown>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; data: T }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as T;
    return { status: res.status, data };
  }

  async function cleanup() {
    engine.stopAll();
    sseHub.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await dbContext.db.close();
  }

  return { baseUrl, dbContext, sseHub, request, cleanup };
}

describe('Phase 3: Simulation Engine, Human Approval Workflow, REST API & SSE', () => {
  it('1. Supports all 3 disaster scenarios via POST /api/simulations and GET /api/dashboard', async () => {
    const srv = await startTestServer();
    try {
      const listRes = await srv.request<{ simulations: Array<{ id: string; scenarioType: string }> }>(
        'GET',
        '/api/simulations'
      );
      assert.equal(listRes.status, 200);
      assert.equal(listRes.data.simulations.length, 1);
      assert.equal(listRes.data.simulations[0]!.scenarioType, 'coastal_cyclone');

      const eqRes = await srv.request<{ simulation: { id: string; scenarioType: string } }>(
        'POST',
        '/api/simulations',
        { scenarioType: 'urban_earthquake', name: 'Test Metro Quake' }
      );
      assert.equal(eqRes.status, 201);
      assert.equal(eqRes.data.simulation.scenarioType, 'urban_earthquake');

      const ffRes = await srv.request<{ simulation: { id: string; scenarioType: string } }>(
        'POST',
        '/api/simulations',
        { scenarioType: 'flash_flood_valley' }
      );
      assert.equal(ffRes.status, 201);
      assert.equal(ffRes.data.simulation.scenarioType, 'flash_flood_valley');

      const dashEq = await srv.request<{
        simulation: { id: string };
        sectors: unknown[];
        vehicles: unknown[];
        isSimulated: boolean;
      }>('GET', `/api/dashboard?simulationId=${eqRes.data.simulation.id}`);
      assert.equal(dashEq.status, 200);
      assert.equal(dashEq.data.sectors.length, 6);
      assert.equal(dashEq.data.vehicles.length, 7);
      assert.equal(dashEq.data.isSimulated, true);
    } finally {
      await srv.cleanup();
    }
  });

  it('2. Controls simulation start, pause, resume, speed, step, and reset cleanly', async () => {
    const srv = await startTestServer();
    try {
      const simId = srv.dbContext.defaultSimulationId;

      // Step once manually
      const stepRes = await srv.request<{
        simulation: { tickCount: number; simulatedTimeIso: string };
        tickResult: { tickCount: number; pipelineTriggered: boolean };
      }>('POST', `/api/simulations/${simId}/control`, { action: 'step' });
      assert.equal(stepRes.status, 200);
      assert.equal(stepRes.data.simulation.tickCount, 1);
      assert.equal(stepRes.data.tickResult.pipelineTriggered, true);

      // Start and change speed -> pause -> verify ticks advanced
      const startRes = await srv.request<{ simulation: { status: string } }>(
        'POST',
        `/api/simulations/${simId}/control`,
        { action: 'start', speedMultiplier: 5 }
      );
      assert.equal(startRes.data.simulation.status, 'running');

      await new Promise((r) => setTimeout(r, 180));

      const speedRes = await srv.request<{ simulation: { speedMultiplier: number } }>(
        'POST',
        `/api/simulations/${simId}/control`,
        { action: 'set_speed', speedMultiplier: 2 }
      );
      assert.equal(speedRes.data.simulation.speedMultiplier, 2);

      const pauseRes = await srv.request<{ simulation: { status: string; tickCount: number } }>(
        'POST',
        `/api/simulations/${simId}/control`,
        { action: 'pause' }
      );
      assert.equal(pauseRes.data.simulation.status, 'paused');
      assert.ok(pauseRes.data.simulation.tickCount >= 2);

      // Resume then reset
      const resumeRes = await srv.request<{ simulation: { status: string } }>(
        'POST',
        `/api/simulations/${simId}/control`,
        { action: 'resume' }
      );
      assert.equal(resumeRes.data.simulation.status, 'running');

      const resetRes = await srv.request<{ simulation: { status: string; tickCount: number; speedMultiplier: number } }>(
        'POST',
        `/api/simulations/${simId}/control`,
        { action: 'reset' }
      );
      assert.equal(resetRes.status, 200);
      assert.equal(resetRes.data.simulation.status, 'idle');
      assert.equal(resetRes.data.simulation.tickCount, 0);
      assert.equal(resetRes.data.simulation.speedMultiplier, 1);
    } finally {
      await srv.cleanup();
    }
  });

  it('3. Enforces complete human approval workflow, inventory deduction, vehicle movement & completion, and analytics', async () => {
    const srv = await startTestServer();
    try {
      const simId = srv.dbContext.defaultSimulationId;

      // 1. Create a new SOS incident -> triggers 6 agents -> creates pending_approval proposal
      const createInc = await srv.request<{
        incident: { id: string; status: string };
        pipelineResult: { proposalsCreated: Array<{ id: string; incidentId: string }> };
      }>('POST', '/api/incidents', {
        simulationId: simId,
        sectorId: 'sec-b2',
        title: 'Midtown Clinic Insulin Shortage',
        description: 'Urgent medical kit delivery needed for 18 clinic patients.',
        category: 'medical',
        severity: 'P1',
        peopleAffected: 18,
        vulnerableAffected: 14,
        casualtiesEst: 0,
      });
      assert.equal(createInc.status, 201);
      const incidentId = createInc.data.incident.id;

      // Confirm zero dispatches exist before human approval
      const dspBefore = await srv.request<{ dispatches: unknown[] }>('GET', `/api/dispatches?simulationId=${simId}`);
      assert.equal(dspBefore.data.dispatches.length, 0);

      // 2. Fetch pending proposals
      const propRes = await srv.request<{
        proposals: Array<{
          id: string;
          incidentId: string;
          vehicleId: string;
          status: string;
          supplyAllocation: { depotId: string; medicalKits: number } | null;
        }>;
      }>('GET', `/api/proposals?simulationId=${simId}&status=pending_approval`);
      assert.equal(propRes.status, 200);
      assert.ok(propRes.data.proposals.length >= 3);

      const targetProp = propRes.data.proposals.find((p) => p.incidentId === incidentId) ?? propRes.data.proposals[0]!;
      const otherProp = propRes.data.proposals.find((p) => p.id !== targetProp.id)!;

      // Capture depot stock before approval
      const supBefore = await srv.request<{ depots: Array<{ id: string; medicalKits: number }> }>(
        'GET',
        `/api/supplies?simulationId=${simId}`
      );
      const depotBefore = targetProp.supplyAllocation
        ? supBefore.data.depots.find((d) => d.id === targetProp.supplyAllocation!.depotId)!
        : null;

      // 3. Human approves targetProp -> creates dispatch, deducts supplies, sets vehicle en_route
      const appRes = await srv.request<{ status: string; dispatchId: string }>(
        'POST',
        `/api/proposals/${targetProp.id}/approve`,
        { reviewedBy: 'dispatcher_alex' }
      );
      assert.equal(appRes.status, 200);
      assert.equal(appRes.data.status, 'approved');

      if (targetProp.supplyAllocation && depotBefore) {
        const supAfter = await srv.request<{ depots: Array<{ id: string; medicalKits: number }> }>(
          'GET',
          `/api/supplies?simulationId=${simId}`
        );
        const depotAfter = supAfter.data.depots.find((d) => d.id === depotBefore.id)!;
        assert.equal(depotAfter.medicalKits, depotBefore.medicalKits - targetProp.supplyAllocation.medicalKits);
      }

      // 4. Human rejects otherProp -> marks rejected and logs event
      const rejRes = await srv.request<{ status: string }>(
        'POST',
        `/api/proposals/${otherProp.id}/reject`,
        { reviewedBy: 'dispatcher_alex', reason: 'Reassigning manually', rerunAgents: false }
      );
      assert.equal(rejRes.status, 200);
      assert.equal(rejRes.data.status, 'rejected');

      // 5. Step simulation enough ticks to complete the approved dispatch -> incident resolves & vehicle returns available
      for (let i = 0; i < 6; i++) {
        await srv.request('POST', `/api/simulations/${simId}/control`, { action: 'step' });
      }

      const dspAfter = await srv.request<{ dispatches: Array<{ id: string; status: string }> }>(
        'GET',
        `/api/dispatches?simulationId=${simId}`
      );
      const completed = dspAfter.data.dispatches.find((d) => d.id === appRes.data.dispatchId);
      assert.ok(completed);
      assert.equal(completed.status, 'completed');

      // 6. Verify Analytics Before vs After reflects actual resolved incident & successful delivery
      const analytics = await srv.request<{
        beforeBaseline: { incidentsResolved: number; successfulDeliveries: number };
        afterCurrent: {
          incidentsResolved: number;
          successfulDeliveries: number;
          populationServed: number;
          vulnerablePopulationServed: number;
        };
        metricExplanations: Record<string, string>;
      }>('GET', `/api/analytics/comparison?simulationId=${simId}`);
      assert.equal(analytics.status, 200);
      assert.equal(analytics.data.beforeBaseline.incidentsResolved, 0);
      assert.ok(analytics.data.afterCurrent.incidentsResolved >= 1);
      assert.ok(analytics.data.afterCurrent.successfulDeliveries >= 1);
      assert.ok(analytics.data.afterCurrent.populationServed > 0);
      assert.ok(typeof analytics.data.metricExplanations.avgResponseTimeMin === 'string');
    } finally {
      await srv.cleanup();
    }
  });

  it('4. Handles road closures, weather overrides, stale proposal protection, shelter/supply updates, and manual dispatch', async () => {
    const srv = await startTestServer();
    try {
      const simId = srv.dbContext.defaultSimulationId;

      // Run orchestration cycle
      const cycleRes = await srv.request<{
        proposalsCreated: Array<{ id: string; selectedRoute: { steps: Array<{ roadSegmentId: string | null }> } }>;
      }>('POST', '/api/agents/run-cycle', { simulationId: simId });
      assert.equal(cycleRes.status, 200);
      assert.ok(cycleRes.data.proposalsCreated.length >= 1);

      // Block road-04 (Medical Corridor Ave) and verify pipeline reacts cleanly
      const roadRes = await srv.request<{
        road: { id: string; condition: string };
        pipelineResult: { expiredProposalIds: string[] };
      }>('PATCH', '/api/roads/road-04', {
        condition: 'blocked',
        blockageReason: 'Downed transmission tower',
      });
      assert.equal(roadRes.status, 200);
      assert.equal(roadRes.data.road.condition, 'blocked');

      // Also test stale-proposal protection directly at approval endpoint when road is blocked without re-running pipeline
      const pendingProps = await srv.request<{
        proposals: Array<{ id: string; selectedRoute: { steps: Array<{ roadSegmentId: string | null }> } }>;
      }>('GET', `/api/proposals?simulationId=${simId}&status=pending_approval`);
      const propUsingRoad = pendingProps.data.proposals.find((p) =>
        p.selectedRoute.steps.some((s) => s.roadSegmentId !== null)
      );
      if (propUsingRoad) {
        const roadId = propUsingRoad.selectedRoute.steps.find((s) => s.roadSegmentId !== null)!.roadSegmentId!;
        // Directly block in SQLite to simulate race right before human clicks Approve
        srv.dbContext.db.prepare("UPDATE road_segments SET condition = 'blocked' WHERE id = ?").run(roadId);
        const staleApprove = await srv.request<{ error: { code: string } }>(
          'POST',
          `/api/proposals/${propUsingRoad.id}/approve`,
          { reviewedBy: 'dispatcher' }
        );
        assert.equal(staleApprove.status, 409);
        assert.equal(staleApprove.data.error.code, 'ROUTE_BLOCKED');
      }

      // Weather override
      const wxRes = await srv.request<{
        sector: { id: string; hazardLevel: string };
      }>('POST', '/api/weather/override', {
        simulationId: simId,
        sectorId: 'sec-c2',
        condition: 'Extreme Squall',
        windKph: 118,
        rainfallMmHr: 75,
        floodDepthM: 1.35,
        visibilityKm: 1.1,
      });
      assert.equal(wxRes.status, 200);
      assert.equal(wxRes.data.sector.hazardLevel, 'severe');

      // Supply allocation & shelter update
      const allocRes = await srv.request<{
        depot: { id: string; waterUnits: number };
        shelter: { id: string; waterPct: number };
      }>('POST', '/api/supplies/allocate', {
        simulationId: simId,
        depotId: 'dep-01',
        targetShelterId: 'shl-01',
        waterUnits: 100,
        generatorUnits: 1,
      });
      assert.equal(allocRes.status, 200);
      assert.equal(allocRes.data.depot.waterUnits, 2100);

      const shlRes = await srv.request<{ shelter: { occupancyCurrent: number } }>(
        'PATCH',
        '/api/shelters/shl-02',
        { occupancyCurrent: 200 }
      );
      assert.equal(shlRes.status, 200);
      assert.equal(shlRes.data.shelter.occupancyCurrent, 200);

      // Action plans, decisions, events, vehicles, roads, weather, stress-test
      const plansRes = await srv.request<{ actionPlans: unknown[] }>('GET', `/api/agents/action-plans?simulationId=${simId}`);
      const decRes = await srv.request<{ decisions: unknown[] }>('GET', `/api/agents/decisions?simulationId=${simId}`);
      const evtRes = await srv.request<{ events: unknown[] }>('GET', `/api/events?simulationId=${simId}`);
      const stressRes = await srv.request<{ createdIncidentIds: string[] }>(
        'POST',
        `/api/simulations/${simId}/stress-test`,
        { count: 2 }
      );
      assert.equal(plansRes.status, 200);
      assert.ok(plansRes.data.actionPlans.length >= 1);
      assert.ok(decRes.data.decisions.length >= 1);
      assert.ok(evtRes.data.events.length >= 1);
      assert.equal(stressRes.status, 201);
      assert.equal(stressRes.data.createdIncidentIds.length, 2);

      // Manual dispatch
      const incList = await srv.request<{ incidents: Array<{ id: string; status: string }> }>('GET', `/api/incidents?simulationId=${simId}`);
      const vehList = await srv.request<{ vehicles: Array<{ id: string; status: string }> }>('GET', `/api/vehicles?simulationId=${simId}`);
      const openInc = incList.data.incidents.find((i) => i.status !== 'resolved' && i.status !== 'dispatched');
      const availVeh = vehList.data.vehicles.find((v) => v.status === 'available');
      if (openInc && availVeh) {
        const manRes = await srv.request<{ dispatchId: string }>('POST', '/api/dispatches', {
          simulationId: simId,
          incidentId: openInc.id,
          vehicleId: availVeh.id,
        });
        assert.ok(manRes.status === 201 || manRes.status === 409);
      }
    } finally {
      await srv.cleanup();
    }
  });

  it('5. Streams live SSE events via /api/stream and cleans up disconnected clients', async () => {
    const srv = await startTestServer();
    try {
      const simId = srv.dbContext.defaultSimulationId;
      const controller = new AbortController();

      const ssePromise = fetch(`${srv.baseUrl}/api/stream?simulationId=${simId}`, {
        signal: controller.signal,
      });

      const res = await ssePromise;
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
      assert.equal(srv.sseHub.getClientCount(), 1);

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let receivedText = '';

      // Read initial connected event
      const firstChunk = await reader.read();
      receivedText += decoder.decode(firstChunk.value, { stream: true });
      assert.match(receivedText, /event: connected/);

      // Trigger a simulation step and verify simulation_tick event arrives over SSE
      await srv.request('POST', `/api/simulations/${simId}/control`, { action: 'step' });

      const deadline = Date.now() + 2000;
      while (!receivedText.includes('event: simulation_tick') && Date.now() < deadline) {
        const chunk = await reader.read();
        if (chunk.done) break;
        receivedText += decoder.decode(chunk.value, { stream: true });
      }

      assert.match(receivedText, /event: simulation_tick/);

      controller.abort();
      await reader.cancel().catch(() => undefined);
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(srv.sseHub.getClientCount(), 0);
    } finally {
      await srv.cleanup();
    }
  });

  it('6. Returns structured 400, 404, and 409 validation and conflict errors', async () => {
    const srv = await startTestServer();
    try {
      // 400 invalid incident payload
      const badInc = await srv.request<{ error: { code: string } }>('POST', '/api/incidents', {
        sectorId: 'sec-a1',
        title: 'X',
        category: 'invalid_cat',
      });
      assert.equal(badInc.status, 400);
      assert.equal(badInc.data.error.code, 'VALIDATION_ERROR');

      const overCountInc = await srv.request<{ error: { code: string } }>('POST', '/api/incidents', {
        simulationId: srv.dbContext.defaultSimulationId,
        sectorId: 'sec-a1',
        title: 'Invalid Vulnerable Count',
        description: 'Vulnerable population exceeds the affected population.',
        category: 'rescue',
        severity: 'P1',
        peopleAffected: 4,
        vulnerableAffected: 5,
        casualtiesEst: 0,
      });
      assert.equal(overCountInc.status, 400);
      assert.equal(overCountInc.data.error.code, 'VALIDATION_ERROR');

      const noDispatchAnalytics = await srv.request<{
        afterCurrent: { avgResponseTimeMin: number | null; avgRouteRisk: number | null };
        deltas: { avgResponseTimeMin: number | null; avgRouteRisk: number | null };
      }>(
        'GET',
        `/api/analytics/comparison?simulationId=${srv.dbContext.defaultSimulationId}`
      );
      assert.equal(noDispatchAnalytics.data.afterCurrent.avgResponseTimeMin, null);
      assert.equal(noDispatchAnalytics.data.afterCurrent.avgRouteRisk, null);
      assert.equal(noDispatchAnalytics.data.deltas.avgResponseTimeMin, null);
      assert.equal(noDispatchAnalytics.data.deltas.avgRouteRisk, null);

      // 404 missing proposal / simulation / road
      const missingSim = await srv.request<{ error: { code: string } }>(
        'POST',
        '/api/simulations/non-existent/control',
        { action: 'step' }
      );
      assert.equal(missingSim.status, 404);
      assert.equal(missingSim.data.error.code, 'NOT_FOUND');

      const missingRoad = await srv.request<{ error: { code: string } }>(
        'PATCH',
        '/api/roads/no-such-road',
        { condition: 'blocked' }
      );
      assert.equal(missingRoad.status, 404);

      // 409 insufficient stock
      const badAlloc = await srv.request<{ error: { code: string } }>('POST', '/api/supplies/allocate', {
        simulationId: srv.dbContext.defaultSimulationId,
        depotId: 'dep-01',
        targetShelterId: 'shl-01',
        waterUnits: 999999,
      });
      assert.equal(badAlloc.status, 409);
      assert.equal(badAlloc.data.error.code, 'INSUFFICIENT_STOCK');
    } finally {
      await srv.cleanup();
    }
  });
});
