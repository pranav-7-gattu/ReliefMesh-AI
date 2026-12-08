import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { RoadSegmentRecord, SectorRecord } from '@reliefmesh/shared';
import { initializeDatabase } from '../../db/init.js';
import {
  ApprovalGateError,
  approveDispatchProposal,
  calculateIncidentPriority,
  evaluateRouteWithAlternative,
  findRouteDijkstra,
  loadMeshContext,
  rejectDispatchProposal,
  runDispatchAgent,
  runHazardAgent,
  runOrchestrationPipeline,
  runShelterAgent,
} from '../index.js';

async function createTestDb() {
  const ctx = await initializeDatabase(':memory:');
  return ctx;
}

describe('Phase 2: Six-Agent Pipeline & Core Algorithms', () => {
  it('1. Priority & Fairness Agent computes transparent weighted scores and prevents remote starvation', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
    const freshUrbanP1 = calculateIncidentPriority(
      {
        severity: 'P1',
        category: 'medical',
        peopleAffected: 60,
        vulnerableAffected: 20,
        casualtiesEst: 2,
        createdAt: '2026-12-08T11:58:00.000Z',
        sectorPopulationEst: 25000,
        sectorCommsDegraded: false,
        availableVehicleTypes: ['ambulance'],
      },
      nowMs
    );

    const agedRemoteP2 = calculateIncidentPriority(
      {
        severity: 'P2',
        category: 'rescue',
        peopleAffected: 35,
        vulnerableAffected: 18,
        casualtiesEst: 1,
        createdAt: '2026-12-08T11:15:00.000Z', // waiting 45 min
        sectorPopulationEst: 9000,
        sectorCommsDegraded: true,
        availableVehicleTypes: ['rescue_truck'],
      },
      nowMs
    );

    const freshRemoteP2 = calculateIncidentPriority(
      {
        severity: 'P2',
        category: 'rescue',
        peopleAffected: 35,
        vulnerableAffected: 18,
        casualtiesEst: 1,
        createdAt: '2026-12-08T11:59:00.000Z',
        sectorPopulationEst: 9000,
        sectorCommsDegraded: true,
        availableVehicleTypes: ['rescue_truck'],
      },
      nowMs
    );

    const weightSum =
      freshUrbanP1.weights.severity +
      freshUrbanP1.weights.population +
      freshUrbanP1.weights.vulnerable +
      freshUrbanP1.weights.waitTime +
      freshUrbanP1.weights.resourceFit;

    assert.ok(Math.abs(weightSum - 1.0) < 1e-6);
    assert.ok(freshUrbanP1.totalScore > freshRemoteP2.totalScore);
    assert.equal(agedRemoteP2.fairnessBoostApplied, true);
    assert.ok(
      agedRemoteP2.waitTimeScore > freshRemoteP2.waitTimeScore + 50,
      'Waiting remote community must receive significant anti-starvation escalation'
    );
    assert.ok(agedRemoteP2.totalScore > freshRemoteP2.totalScore + 10);
  });

  it('2. Risk-Aware Routing excludes blocked roads and prefers safer bypass over risky shortcut', () => {
    const sectors: SectorRecord[] = [
      { id: 'A', simulationId: 's', code: 'A', name: 'A', gridX: 0, gridY: 0, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'low', powerStatus: 'online', commsStatus: 'online', isSimulated: true },
      { id: 'B', simulationId: 's', code: 'B', name: 'B', gridX: 1, gridY: 0, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'high', powerStatus: 'online', commsStatus: 'online', isSimulated: true },
      { id: 'C', simulationId: 's', code: 'C', name: 'C', gridX: 0, gridY: 1, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'low', powerStatus: 'online', commsStatus: 'online', isSimulated: true },
      { id: 'D', simulationId: 's', code: 'D', name: 'D', gridX: 1, gridY: 1, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'low', powerStatus: 'online', commsStatus: 'online', isSimulated: true },
    ];

    const roads: RoadSegmentRecord[] = [
      // Direct risky flooded route A -> B -> D (base time 8 min, high flood/env risk)
      { id: 'r1', simulationId: 's', fromSectorId: 'A', toSectorId: 'B', name: 'Flooded Causeway', condition: 'flooded', baseTimeMin: 4, floodSeverity: 0.78, envRisk: 0.80, blockageReason: null, isSimulated: true, updatedAt: '' },
      { id: 'r2', simulationId: 's', fromSectorId: 'B', toSectorId: 'D', name: 'Hazard Bridge', condition: 'flooded', baseTimeMin: 4, floodSeverity: 0.72, envRisk: 0.75, blockageReason: null, isSimulated: true, updatedAt: '' },
      // Safer slightly longer bypass A -> C -> D (base time 11 min, clear & low risk)
      { id: 'r3', simulationId: 's', fromSectorId: 'A', toSectorId: 'C', name: 'Highland West', condition: 'clear', baseTimeMin: 5.5, floodSeverity: 0.02, envRisk: 0.05, blockageReason: null, isSimulated: true, updatedAt: '' },
      { id: 'r4', simulationId: 's', fromSectorId: 'C', toSectorId: 'D', name: 'Ridgeway North', condition: 'clear', baseTimeMin: 5.5, floodSeverity: 0.02, envRisk: 0.05, blockageReason: null, isSimulated: true, updatedAt: '' },
    ];

    const evalResult = evaluateRouteWithAlternative({
      fromSectorId: 'A',
      toSectorId: 'D',
      unitType: 'ambulance',
      sectors,
      roads,
    });

    assert.equal(evalResult.safestRoute.isFeasible, true);
    assert.deepEqual(evalResult.safestRoute.sectorIds, ['A', 'C', 'D']);
    assert.ok(evalResult.fastestAlternative !== null);
    assert.deepEqual(evalResult.fastestAlternative!.sectorIds, ['A', 'B', 'D']);
    assert.ok(evalResult.safestRoute.totalRiskScore < evalResult.fastestAlternative!.totalRiskScore);
    assert.match(evalResult.safetyExplanation, /reducing route hazard risk/i);

    // Block r3 & r1: ground ambulance should now have no feasible route
    const allBlocked = roads.map((r) =>
      r.id === 'r1' || r.id === 'r3' ? { ...r, condition: 'blocked' as const } : r
    );
    const blockedGround = findRouteDijkstra({
      fromSectorId: 'A',
      toSectorId: 'D',
      unitType: 'ambulance',
      sectors,
      roads: allBlocked,
      riskAware: true,
    });
    assert.equal(blockedGround.isFeasible, false);
  });

  it('3. Supports distinct boat, drone, and ground vehicle capabilities across flooded and blocked sectors', () => {
    const sectors: SectorRecord[] = [
      { id: 'A', simulationId: 's', code: 'A', name: 'A', gridX: 0, gridY: 0, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'severe', powerStatus: 'outage', commsStatus: 'degraded', isSimulated: true },
      { id: 'B', simulationId: 's', code: 'B', name: 'B', gridX: 1, gridY: 0, populationEst: 1000, vulnerablePopEst: 100, hazardLevel: 'high', powerStatus: 'online', commsStatus: 'online', isSimulated: true },
    ];

    const deepFloodRoad: RoadSegmentRecord[] = [
      { id: 'r1', simulationId: 's', fromSectorId: 'A', toSectorId: 'B', name: 'Submerged Pier Rd', condition: 'flooded', baseTimeMin: 6, floodSeverity: 0.88, envRisk: 0.5, blockageReason: null, isSimulated: true, updatedAt: '' },
    ];

    const groundRoute = findRouteDijkstra({
      fromSectorId: 'A',
      toSectorId: 'B',
      unitType: 'ambulance',
      sectors,
      roads: deepFloodRoad,
      riskAware: true,
    });
    const boatRoute = findRouteDijkstra({
      fromSectorId: 'A',
      toSectorId: 'B',
      unitType: 'boat',
      sectors,
      roads: deepFloodRoad,
      riskAware: true,
    });

    assert.equal(groundRoute.isFeasible, false, 'Light ambulance must not enter 0.88 deep flood');
    assert.equal(boatRoute.isFeasible, true, 'Boat must traverse flooded corridor');
    assert.equal(boatRoute.mode, 'boat');

    // Now hard-block the road completely; drone still reaches via aerial corridor
    const blockedRoad: RoadSegmentRecord[] = [
      { ...deepFloodRoad[0]!, condition: 'blocked', blockageReason: 'Collapsed overpass' },
    ];
    const boatBlocked = findRouteDijkstra({
      fromSectorId: 'A',
      toSectorId: 'B',
      unitType: 'boat',
      sectors,
      roads: blockedRoad,
      riskAware: true,
    });
    const droneAerial = findRouteDijkstra({
      fromSectorId: 'A',
      toSectorId: 'B',
      unitType: 'drone',
      sectors,
      roads: blockedRoad,
      riskAware: true,
    });

    assert.equal(boatBlocked.isFeasible, false);
    assert.equal(droneAerial.isFeasible, true);
    assert.equal(droneAerial.mode, 'drone');
    assert.equal(droneAerial.steps[0]?.condition, 'aerial');
  });

  it('4. HazardAgent updates sector hazard levels & road risk from simulated weather', async () => {
    const { db, defaultSimulationId } = await createTestDb();
    try {
      db.prepare(`
        UPDATE weather_snapshots
        SET wind_kph = 115, rainfall_mm_hr = 78, flood_depth_m = 1.4, visibility_km = 1.0, severity_index = 0.2
        WHERE simulation_id = ? AND sector_id = 'sec-c2'
      `).run(defaultSimulationId);

      const ctx = await loadMeshContext(db, defaultSimulationId, 'cyc-wx-test');
      runHazardAgent(ctx);

      const secC2 = ctx.sectors.find((s) => s.id === 'sec-c2')!;
      assert.equal(secC2.hazardLevel, 'severe');
      const wxDecision = ctx.decisions.find((d) => d.agentName === 'HazardAgent' && d.targetId === 'sec-c2');
      assert.ok(wxDecision);
      assert.match(wxDecision.decisionSummary, /SIMULATED/);
    } finally {
      db.close();
    }
  });

  it('5. ShelterAgent detects overcrowded shelters, recommends alternatives, and flags supply reallocations', async () => {
    const { db, defaultSimulationId } = await createTestDb();
    try {
      // Make shl-01 full (450/450) and low water (30%), keep shl-02 open (145/600)
      db.prepare(`
        UPDATE shelters SET occupancy_current = 450, water_pct = 30, power_pct = 40 WHERE id = 'shl-01'
      `).run();

      const ctx = await loadMeshContext(db, defaultSimulationId, 'cyc-shelter-test');
      ctx.candidateProposals.push({
        incidentId: 'inc-02',
        vehicleId: 'veh-01',
        shelterId: null,
        supplyAllocation: null,
        routeEval: {
          safestRoute: { mode: 'ground', sectorIds: ['sec-b2', 'sec-b1'], steps: [], totalTimeMin: 4, totalRiskScore: 0.1, isFeasible: true },
          fastestAlternative: null,
          safetyExplanation: 'test',
        },
        priorityScore: 85,
        matchScore: 80,
        rationale: 'test',
      });

      runShelterAgent(ctx);

      const shl1 = ctx.shelters.find((s) => s.id === 'shl-01')!;
      assert.equal(shl1.status, 'full');

      const rec1 = ctx.shelterRecommendations.find((r) => r.shelterId === 'shl-01')!;
      assert.equal(rec1.status, 'full');
      assert.ok(rec1.recommendedAlternativeShelterId !== null);
      assert.notEqual(rec1.recommendedAlternativeShelterId, 'shl-01');
      assert.ok(rec1.reallocationNeeded !== null && rec1.reallocationNeeded.waterUnits > 0);

      // Candidate proposal must NOT be assigned to full shl-01
      assert.notEqual(ctx.candidateProposals[0]!.shelterId, 'shl-01');
      assert.ok(ctx.candidateProposals[0]!.shelterId !== null);
    } finally {
      db.close();
    }
  });

  it('6. DispatchAgent & CoordinationAgent resolve competing vehicle claims fairly without duplicate assignments', async () => {
    const { db, defaultSimulationId } = await createTestDb();
    try {
      // Leave only ONE medical-capable unit (veh-01 ambulance) and ONE backup rescue_truck (veh-03) available; mark others maintenance
      db.prepare(`
        UPDATE vehicles SET status = 'maintenance' WHERE id NOT IN ('veh-01', 'veh-03')
      `).run();

      // Make two medical incidents on dry passable corridors (sec-b1 and sec-b2) compete for veh-01
      db.prepare(`
        UPDATE incidents SET category = 'medical', severity = 'P1', people_affected = 80, vulnerable_affected = 30 WHERE id = 'inc-02'
      `).run();
      db.prepare(`
        UPDATE incidents SET category = 'medical', severity = 'P2', people_affected = 20, vulnerable_affected = 2 WHERE id = 'inc-04'
      `).run();
      // Resolve inc-01 and inc-03 so test isolates inc-02 vs inc-04 contention
      db.prepare(`UPDATE incidents SET status = 'resolved' WHERE id IN ('inc-01', 'inc-03')`).run();

      const result = await runOrchestrationPipeline(db, defaultSimulationId);

      assert.equal(result.proposalsCreated.length, 2);
      const vehicleIds = result.proposalsCreated.map((p) => p.vehicleId);
      assert.equal(new Set(vehicleIds).size, 2, 'No vehicle may be assigned twice');

      // Higher priority inc-02 wins veh-01; lower priority inc-04 is resolved to backup veh-03
      const p2 = result.proposalsCreated.find((p) => p.incidentId === 'inc-02')!;
      const p4 = result.proposalsCreated.find((p) => p.incidentId === 'inc-04')!;
      assert.equal(p2.vehicleId, 'veh-01');
      assert.equal(p4.vehicleId, 'veh-03');
      assert.ok(
        result.conflictsResolved.some((c) => c.conflictType === 'vehicle_contention' && c.winningIncidentId === 'inc-02')
      );
    } finally {
      db.close();
    }
  });

  it('7. Full six-agent pipeline creates pending_approval proposals (never auto-dispatches) and is idempotent across cycles', async () => {
    const { db, defaultSimulationId } = await createTestDb();
    try {
      const run1 = await runOrchestrationPipeline(db, defaultSimulationId);

      assert.ok(run1.proposalsCreated.length >= 3);
      assert.ok(run1.decisionsCount >= 6);
      assert.equal(run1.isSimulated, true);

      // Verify zero live dispatches were auto-created
      const dispatchCount = (
        db.prepare('SELECT COUNT(*) AS count FROM dispatches').get() as { count: number }
      ).count;
      assert.equal(Number(dispatchCount), 0, 'Pipeline must never bypass human approval gate');

      // Verify all staged proposals are pending_approval
      const pendingRows = db
        .prepare("SELECT status FROM dispatch_proposals WHERE simulation_id = ?")
        .all(defaultSimulationId) as Array<{ status: string }>;
      assert.ok(pendingRows.every((r) => r.status === 'pending_approval'));

      // Run a second cycle immediately: must NOT create duplicate proposals
      const run2 = await runOrchestrationPipeline(db, defaultSimulationId);
      assert.equal(run2.proposalsCreated.length, 0, 'Repeated cycle must not duplicate pending proposals');

      // Block a road used by one of the pending proposals and run cycle 3 -> stale proposal expires & reroutes
      const propWithSteps = run1.proposalsCreated.find((p) => p.selectedRoute.steps.some((s) => s.roadSegmentId !== null));
      if (propWithSteps) {
        const usedRoadId = propWithSteps.selectedRoute.steps.find((s) => s.roadSegmentId !== null)!.roadSegmentId!;
        db.prepare("UPDATE road_segments SET condition = 'blocked', blockage_reason = 'Test collapse' WHERE id = ?").run(usedRoadId);
        const run3 = await runOrchestrationPipeline(db, defaultSimulationId);
        assert.ok(run3.expiredProposalIds.includes(propWithSteps.id));
      }
    } finally {
      db.close();
    }
  });

  it('8. Human approval gate enforces approve/reject workflow, inventory deduction, and stale-route protection', async () => {
    const { db, defaultSimulationId } = await createTestDb();
    try {
      const run1 = await runOrchestrationPipeline(db, defaultSimulationId);
      const medicalProposal = run1.proposalsCreated.find((p) => p.incidentId === 'inc-02')!;
      const rescueProposal = run1.proposalsCreated.find((p) => p.incidentId === 'inc-01')!;
      assert.ok(medicalProposal);
      assert.ok(rescueProposal);

      // Record depot medical kits before approval
      const depotBefore = medicalProposal.supplyAllocation
        ? (
            db
              .prepare('SELECT medical_kits FROM supply_depots WHERE id = ?')
              .get(medicalProposal.supplyAllocation.depotId) as { medical_kits: number }
          ).medical_kits
        : null;

      // Human approves medicalProposal
      const approval = await approveDispatchProposal(db, medicalProposal.id, 'commander_rajeev');
      assert.equal(approval.status, 'approved');

      const dispatchRow = db
        .prepare('SELECT status, approved_by FROM dispatches WHERE id = ?')
        .get(approval.dispatchId) as { status: string; approved_by: string };
      assert.equal(dispatchRow.status, 'en_route');
      assert.equal(dispatchRow.approved_by, 'commander_rajeev');

      const vehicleRow = db
        .prepare('SELECT status FROM vehicles WHERE id = ?')
        .get(medicalProposal.vehicleId) as { status: string };
      assert.equal(vehicleRow.status, 'en_route');

      if (medicalProposal.supplyAllocation && depotBefore !== null) {
        const depotAfter = (
          db
            .prepare('SELECT medical_kits FROM supply_depots WHERE id = ?')
            .get(medicalProposal.supplyAllocation.depotId) as { medical_kits: number }
        ).medical_kits;
        assert.equal(depotAfter, depotBefore - medicalProposal.supplyAllocation.medicalKits);
      }

      // Approving same proposal twice must throw INVALID_STATUS
      await assert.rejects(
        () => approveDispatchProposal(db, medicalProposal.id),
        (err: unknown) => err instanceof ApprovalGateError && err.code === 'INVALID_STATUS'
      );

      // Human rejects rescueProposal
      const rejection = await rejectDispatchProposal(
        db,
        rescueProposal.id,
        'commander_rajeev',
        'Hold unit for closer staging'
      );
      assert.equal(rejection.status, 'rejected');

      // Next orchestration cycle must NOT repeat the rejected (incidentId, vehicleId) pairing
      const runAfterReject = await runOrchestrationPipeline(db, defaultSimulationId);
      const repeatedSamePair = runAfterReject.proposalsCreated.find(
        (p) => p.incidentId === rescueProposal.incidentId && p.vehicleId === rescueProposal.vehicleId
      );
      assert.equal(repeatedSamePair, undefined);

      // If a pending proposal's route becomes blocked before human clicks Approve, gate rejects and expires it
      const nextProposal = runAfterReject.proposalsCreated.find((p) =>
        p.selectedRoute.steps.some((s) => s.roadSegmentId !== null)
      );
      if (nextProposal) {
        const roadId = nextProposal.selectedRoute.steps.find((s) => s.roadSegmentId !== null)!.roadSegmentId!;
        db.prepare("UPDATE road_segments SET condition = 'blocked' WHERE id = ?").run(roadId);
        await assert.rejects(
          () => approveDispatchProposal(db, nextProposal.id),
          (err: unknown) => err instanceof ApprovalGateError && err.code === 'ROUTE_BLOCKED'
        );
        const staleProposal = db
          .prepare('SELECT status FROM dispatch_proposals WHERE id = ?')
          .get(nextProposal.id) as { status: string };
        assert.equal(staleProposal.status, 'expired');
      }
    } finally {
      db.close();
    }
  });
});
