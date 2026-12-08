import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  AnalyticsComparisonResponse,
  DashboardSnapshotResponse,
  EventLogRecord,
} from '@reliefmesh/shared';
import { NavRail, PAGES } from '../components/NavRail';
import { TopCommandBar } from '../components/TopCommandBar';
import { ConfirmModal } from '../components/ConfirmModal';
import { SosModal } from '../components/SosModal';
import { CommandCentrePage } from '../pages/CommandCentrePage';
import { TacticalMapPage } from '../pages/TacticalMapPage';
import { IncidentsPage } from '../pages/IncidentsPage';
import { FleetDispatchPage } from '../pages/FleetDispatchPage';
import { InventorySheltersPage } from '../pages/InventorySheltersPage';
import { AgentControlRoomPage } from '../pages/AgentControlRoomPage';
import { AnalyticsPage } from '../pages/AnalyticsPage';
import { SimulatorPage } from '../pages/SimulatorPage';
import { MapInspector } from '../components/map/MapInspector';
import { buildSelectableRoutes, resolveMarkerCollisions } from '../components/map/mapGeometry';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MOCK_DASHBOARD: DashboardSnapshotResponse = {
  simulation: {
    id: 'sim-coastal-cyclone-01',
    name: 'Coastal Cyclone Delta (Simulated)',
    scenarioType: 'coastal_cyclone',
    status: 'paused',
    tickCount: 3,
    speedMultiplier: 2,
    simulatedTimeIso: '2026-12-08T06:06:00.000Z',
    baselineCapturedAt: '2026-12-08T06:00:00.000Z',
    createdAt: '2026-12-08T06:00:00.000Z',
    updatedAt: '2026-12-08T06:06:00.000Z',
  },
  kpis: {
    totalIncidents: 4,
    openIncidents: 3,
    criticalP1Count: 2,
    resolvedIncidents: 1,
    pendingProposalsCount: 1,
    activeDispatchesCount: 1,
    availableVehiclesCount: 5,
    totalVehiclesCount: 7,
    blockedRoadsCount: 1,
    avgEtaMin: 6.5,
    shelterOccupancyPct: 38.2,
    totalSupplyUnits: 6100,
  },
  sectors: [
    {
      id: 'sec-a1',
      simulationId: 'sim-coastal-cyclone-01',
      code: 'A1',
      name: 'Harbor Ward',
      gridX: 0,
      gridY: 0,
      populationEst: 14200,
      vulnerablePopEst: 3100,
      hazardLevel: 'severe',
      powerStatus: 'outage',
      commsStatus: 'degraded',
      isSimulated: true,
    },
    {
      id: 'sec-b1',
      simulationId: 'sim-coastal-cyclone-01',
      code: 'B1',
      name: 'Rivergate Medical Hub',
      gridX: 0,
      gridY: 1,
      populationEst: 18500,
      vulnerablePopEst: 5400,
      hazardLevel: 'high',
      powerStatus: 'degraded',
      commsStatus: 'online',
      isSimulated: true,
    },
  ],
  incidents: [
    {
      id: 'inc-01',
      simulationId: 'sim-coastal-cyclone-01',
      sectorId: 'sec-a1',
      title: 'Flooded Senior Care Wing',
      description: 'Ground-floor storm surge trapped 38 elderly residents.',
      category: 'rescue',
      severity: 'P1',
      status: 'proposed',
      peopleAffected: 52,
      vulnerableAffected: 38,
      casualtiesEst: 2,
      priorityScore: 88.4,
      priorityBreakdown: {
        severityScore: 100,
        populationScore: 40,
        vulnerableScore: 89,
        waitTimeScore: 22,
        resourceFitScore: 100,
        fairnessBoostApplied: true,
        weights: { severity: 0.32, population: 0.2, vulnerable: 0.22, waitTime: 0.16, resourceFit: 0.1 },
        totalScore: 88.4,
      },
      posX: 165,
      posY: 95,
      createdAt: '2026-12-08T06:00:00.000Z',
      updatedAt: '2026-12-08T06:04:00.000Z',
      resolvedAt: null,
    },
  ],
  roads: [
    {
      id: 'road-01',
      simulationId: 'sim-coastal-cyclone-01',
      fromSectorId: 'sec-a1',
      toSectorId: 'sec-b1',
      name: 'Harbor Causeway',
      condition: 'blocked',
      baseTimeMin: 6,
      floodSeverity: 0.92,
      envRisk: 0.88,
      blockageReason: 'Storm surge debris blockage (Simulated)',
      isSimulated: true,
      updatedAt: '2026-12-08T06:00:00.000Z',
    },
  ],
  vehicles: [
    {
      id: 'veh-01',
      simulationId: 'sim-coastal-cyclone-01',
      callsign: 'MED-01',
      unitType: 'ambulance',
      status: 'available',
      currentSectorId: 'sec-b1',
      posX: 210,
      posY: 260,
      capacity: 4,
      fuelPct: 92,
      assignedIncidentId: null,
      route: null,
      isSimulated: true,
      updatedAt: '2026-12-08T06:00:00.000Z',
    },
    {
      id: 'veh-06',
      simulationId: 'sim-coastal-cyclone-01',
      callsign: 'BOT-01',
      unitType: 'boat',
      status: 'en_route',
      currentSectorId: 'sec-a1',
      posX: 190,
      posY: 130,
      capacity: 10,
      fuelPct: 88,
      assignedIncidentId: 'inc-01',
      route: {
        mode: 'boat',
        sectorIds: ['sec-b1', 'sec-a1'],
        steps: [],
        totalTimeMin: 6.5,
        totalRiskScore: 0.25,
        isFeasible: true,
      },
      isSimulated: true,
      updatedAt: '2026-12-08T06:04:00.000Z',
    },
  ],
  shelters: [
    {
      id: 'shl-01',
      simulationId: 'sim-coastal-cyclone-01',
      sectorId: 'sec-b1',
      name: 'Rivergate Civic Shelter',
      status: 'near_capacity',
      capacityTotal: 450,
      occupancyCurrent: 400,
      medicalBedsTotal: 40,
      medicalBedsUsed: 30,
      waterPct: 48,
      powerPct: 50,
      posX: 180,
      posY: 240,
      updatedAt: '2026-12-08T06:00:00.000Z',
    },
    {
      id: 'shl-02',
      simulationId: 'sim-coastal-cyclone-01',
      sectorId: 'sec-b1',
      name: 'Eastwood Dome',
      status: 'open',
      capacityTotal: 600,
      occupancyCurrent: 145,
      medicalBedsTotal: 25,
      medicalBedsUsed: 5,
      waterPct: 95,
      powerPct: 96,
      posX: 175,
      posY: 420,
      updatedAt: '2026-12-08T06:00:00.000Z',
    },
  ],
  depots: [
    {
      id: 'dep-01',
      simulationId: 'sim-coastal-cyclone-01',
      sectorId: 'sec-b1',
      name: 'Eastwood Staging Depot',
      foodUnits: 1400,
      waterUnits: 2200,
      medicalKits: 180,
      generatorUnits: 14,
      updatedAt: '2026-12-08T06:00:00.000Z',
    },
  ],
  weather: [
    {
      id: 'wx-a1',
      simulationId: 'sim-coastal-cyclone-01',
      sectorId: 'sec-a1',
      condition: 'Cyclonic Surge',
      windKph: 112,
      rainfallMmHr: 74,
      floodDepthM: 1.45,
      visibilityKm: 1.2,
      severityIndex: 0.91,
      isSimulated: true,
      recordedAt: '2026-12-08T06:04:00.000Z',
    },
  ],
  proposals: [
    {
      id: 'prop-1',
      simulationId: 'sim-coastal-cyclone-01',
      cycleId: 'cyc-1',
      incidentId: 'inc-01',
      vehicleId: 'veh-01',
      shelterId: 'shl-02',
      supplyAllocation: {
        depotId: 'dep-01',
        depotName: 'Eastwood Staging Depot',
        foodUnits: 0,
        waterUnits: 15,
        medicalKits: 12,
        generatorUnits: 1,
      },
      selectedRoute: {
        mode: 'ground',
        sectorIds: ['sec-b1', 'sec-a1'],
        steps: [
          {
            fromSectorId: 'sec-b1',
            toSectorId: 'sec-a1',
            roadSegmentId: 'road-02',
            roadName: 'Seawall Boulevard',
            condition: 'flooded',
            estimatedTimeMin: 9.5,
            edgeRisk: 0.35,
          },
        ],
        totalTimeMin: 9.5,
        totalRiskScore: 0.35,
        isFeasible: true,
      },
      alternativeRoute: null,
      etaMin: 9.5,
      routeRiskScore: 0.35,
      safetyExplanation: 'Excluded blocked Harbor Causeway; selected Seawall Boulevard [SIMULATED].',
      priorityScore: 88.4,
      status: 'pending_approval',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-12-08T06:04:00.000Z',
    },
  ],
  dispatches: [
    {
      id: 'dsp-1',
      simulationId: 'sim-coastal-cyclone-01',
      proposalId: 'prop-0',
      incidentId: 'inc-01',
      vehicleId: 'veh-06',
      shelterId: 'shl-02',
      route: {
        mode: 'boat',
        sectorIds: ['sec-b1', 'sec-a1'],
        steps: [],
        totalTimeMin: 6.5,
        totalRiskScore: 0.25,
        isFeasible: true,
      },
      etaMin: 6.5,
      routeRiskScore: 0.25,
      status: 'en_route',
      approvedBy: 'human_dispatcher',
      createdAt: '2026-12-08T06:02:00.000Z',
      completedAt: null,
    },
  ],
  latestActionPlan: {
    id: 'plan-1',
    simulationId: 'sim-coastal-cyclone-01',
    cycleId: 'cyc-1',
    summary: 'Coordinated Cycle cyc-1 [SIMULATED]: Staged 1 proposal, resolved 1 contention.',
    conflictsDetectedCount: 1,
    conflictsResolved: [
      {
        conflictType: 'vehicle_contention',
        resourceId: 'veh-01',
        winningIncidentId: 'inc-01',
        affectedIncidentIds: ['inc-01'],
        resolution: 'Awarded MED-01 to highest-priority inc-01 [SIMULATED].',
      },
    ],
    proposalsCreatedCount: 1,
    isSimulated: true,
    createdAt: '2026-12-08T06:04:00.000Z',
  },
  recentDecisions: [
    {
      id: 'dec-1',
      simulationId: 'sim-coastal-cyclone-01',
      cycleId: 'cyc-1',
      agentName: 'PriorityAgent',
      stageOrder: 1,
      targetType: 'incident',
      targetId: 'inc-01',
      decisionSummary: 'Scored P1 incident at 88.4/100 [SIMULATED]',
      rationale: 'Weighted score breakdown computed.',
      confidence: 0.96,
      inputsJson: {},
      outputsJson: {},
      isSimulated: true,
      createdAt: '2026-12-08T06:04:00.000Z',
    },
    {
      id: 'dec-4',
      simulationId: 'sim-coastal-cyclone-01',
      cycleId: 'cyc-1',
      agentName: 'DispatchAgent',
      stageOrder: 4,
      targetType: 'incident',
      targetId: 'inc-01',
      decisionSummary: 'Prepared proposal with MED-01 [SIMULATED]',
      rationale: 'Matched ambulance capacity and depot stock.',
      confidence: 0.91,
      inputsJson: {},
      outputsJson: {},
      isSimulated: true,
      createdAt: '2026-12-08T06:04:00.000Z',
    },
  ],
  recentEvents: [
    {
      id: 'evt-1',
      simulationId: 'sim-coastal-cyclone-01',
      level: 'info',
      category: 'simulation',
      message: 'Scenario initialized [SIMULATED].',
      metadataJson: {},
      isSimulated: true,
      createdAt: '2026-12-08T06:00:00.000Z',
    },
  ],
  isSimulated: true,
};

const MOCK_ANALYTICS: AnalyticsComparisonResponse = {
  simulationId: 'sim-coastal-cyclone-01',
  tickCount: 3,
  isSimulated: true,
  beforeBaseline: {
    avgResponseTimeMin: 28.5,
    incidentsResolved: 0,
    pendingIncidents: 4,
    populationServed: 0,
    vulnerablePopulationServed: 0,
    successfulDeliveries: 0,
    failedOrDelayedDeliveries: 0,
    resourceUtilizationPct: 0,
    shelterOccupancyPct: 31.1,
    incidentCoveragePct: 0,
    avgRouteRisk: 0.78,
  },
  afterCurrent: {
    avgResponseTimeMin: 6.5,
    incidentsResolved: 1,
    pendingIncidents: 3,
    populationServed: 52,
    vulnerablePopulationServed: 38,
    successfulDeliveries: 1,
    failedOrDelayedDeliveries: 0,
    resourceUtilizationPct: 28.6,
    shelterOccupancyPct: 38.2,
    incidentCoveragePct: 50,
    avgRouteRisk: 0.25,
  },
  deltas: {
    avgResponseTimeMin: -22.0,
    incidentsResolved: 1,
    pendingIncidents: -1,
    populationServed: 52,
    vulnerablePopulationServed: 38,
    successfulDeliveries: 1,
    failedOrDelayedDeliveries: 0,
    resourceUtilizationPct: 28.6,
    shelterOccupancyPct: 7.1,
    incidentCoveragePct: 50,
    avgRouteRisk: -0.53,
  },
  metricExplanations: {
    avgResponseTimeMin: 'Mean ETA across dispatches.',
    incidentsResolved: 'Resolved incident count.',
    pendingIncidents: 'Unresolved incident count.',
    populationServed: 'Affected population covered.',
    vulnerablePopulationServed: 'Vulnerable population covered.',
    successfulDeliveries: 'Completed dispatches.',
    failedOrDelayedDeliveries: 'Cancelled or expired count.',
    resourceUtilizationPct: 'Deployed fleet percentage.',
    shelterOccupancyPct: 'Total shelter utilization percentage.',
    incidentCoveragePct: 'Covered incident percentage.',
    avgRouteRisk: 'Mean route risk score.',
  },
};

const noopAsync = async () => {};
const noop = () => {};

describe('Phase 4: Frontend Pages, SVG Tactical Map, Navigation & Responsive CSS', () => {
  it('1. Renders TopCommandBar, NavRail (all 8 routes), ConfirmModal, and SosModal cleanly', () => {
    assert.equal(PAGES.length, 8);

    const topHtml = renderToStaticMarkup(
      <TopCommandBar
        simulations={[MOCK_DASHBOARD.simulation]}
        activeSimulation={MOCK_DASHBOARD.simulation}
        sseStatus="connected"
        busyAction={null}
        onSelectSimulation={noop}
        onControl={noop}
        onOpenSos={noop}
      />
    );
    assert.match(topHtml, /ReliefMesh AI/);
    assert.match(topHtml, /One emergency\. Multiple intelligent agents\. One coordinated response\./);
    assert.match(topHtml, /SIMULATED ENVIRONMENT/);
    assert.match(topHtml, /SSE: connected/);

    const navHtml = renderToStaticMarkup(
      <NavRail activePage="command" openIncidentsCount={3} pendingProposalsCount={1} onNavigate={noop} />
    );
    for (const p of PAGES) {
      const escaped = p.label.replace(/&/g, '&amp;');
      assert.ok(navHtml.includes(escaped), `NavRail missing page ${p.label}`);
    }

    const modalHtml = renderToStaticMarkup(
      <ConfirmModal
        open={true}
        title="Confirm Dispatch"
        description="Proceed?"
        confirmLabel="Confirm"
        requireReason={true}
        onConfirm={noop}
        onCancel={noop}
      />
    );
    assert.match(modalHtml, /Confirm Dispatch/);

    const sosHtml = renderToStaticMarkup(
      <SosModal open={true} sectors={MOCK_DASHBOARD.sectors} onSubmit={noopAsync} onClose={noop} />
    );
    assert.match(sosHtml, /Report Simulated SOS Incident/);
  });

  it('2. Renders Page 1 (Command Centre) & Page 2 (Live Tactical Map SVG with layers)', () => {
    const cmdHtml = renderToStaticMarkup(
      <CommandCentrePage
        dashboard={MOCK_DASHBOARD}
        analytics={MOCK_ANALYTICS}
        busyAction={null}
        onNavigate={noop}
        onRunCycle={noop}
      />
    );
    assert.match(cmdHtml, /Command Centre/);
    assert.match(cmdHtml, /Flooded Senior Care Wing/);
    assert.match(cmdHtml, /Coordinated Cycle cyc-1/);

    const mapHtml = renderToStaticMarkup(<TacticalMapPage dashboard={MOCK_DASHBOARD} />);
    assert.match(mapHtml, /Live Tactical Map/);
    assert.match(mapHtml, /SIMULATED TACTICAL ENVIRONMENT/);
    assert.match(mapHtml, /<svg[^>]*role="img"/);
    assert.match(mapHtml, /Harbor Causeway/);
    assert.match(mapHtml, /MED-01/);
    assert.match(mapHtml, /BOT-01/);
  });

  it('3. Renders Page 3 (Incident Management) & Page 4 (Fleet & Dispatch with Human Approval Gate)', () => {
    const incHtml = renderToStaticMarkup(
      <IncidentsPage
        dashboard={MOCK_DASHBOARD}
        busyAction={null}
        onCreateIncident={noopAsync}
        onUpdateIncident={noopAsync}
      />
    );
    assert.match(incHtml, /Incident Management/);
    assert.match(incHtml, /88\.4/);
    assert.match(incHtml, /Weighted Priority Formula Breakdown/);
    assert.match(incHtml, /Anti-starvation community fairness boost/);

    const dspHtml = renderToStaticMarkup(
      <FleetDispatchPage
        dashboard={MOCK_DASHBOARD}
        busyAction={null}
        onApproveProposal={noopAsync}
        onRejectProposal={noopAsync}
        onManualDispatch={noopAsync}
      />
    );
    assert.match(dspHtml, /Fleet &amp; Dispatch/);
    assert.match(dspHtml, /Approve Dispatch/);
    assert.match(dspHtml, /Reject Proposal/);
    assert.match(dspHtml, /Excluded blocked Harbor Causeway/);
  });

  it('4. Renders Page 5 (Inventory & Shelters) & Page 6 (AI Agent Control Room)', () => {
    const shlHtml = renderToStaticMarkup(
      <InventorySheltersPage
        dashboard={MOCK_DASHBOARD}
        busyAction={null}
        onAllocateSupplies={noopAsync}
        onUpdateShelter={noopAsync}
      />
    );
    assert.match(shlHtml, /Inventory &amp; Shelters/);
    assert.match(shlHtml, /Rivergate Civic Shelter/);
    assert.match(shlHtml, /Eastwood Dome/);
    assert.match(shlHtml, /Low water\/power reserves/);

    const plans: ActionPlanRecord[] = MOCK_DASHBOARD.latestActionPlan ? [MOCK_DASHBOARD.latestActionPlan] : [];
    const decs: AgentDecisionRecord[] = MOCK_DASHBOARD.recentDecisions;
    const agtHtml = renderToStaticMarkup(
      <AgentControlRoomPage
        dashboard={MOCK_DASHBOARD}
        allDecisions={decs}
        actionPlans={plans}
        busyAction={null}
        onRunCycle={noopAsync}
      />
    );
    assert.match(agtHtml, /Priority &amp; Fairness Agent/);
    assert.match(agtHtml, /Weather &amp; Hazard Agent/);
    assert.match(agtHtml, /Risk-Aware Routing Agent/);
    assert.match(agtHtml, /Resource &amp; Dispatch Agent/);
    assert.match(agtHtml, /Shelter &amp; Evacuation Agent/);
    assert.match(agtHtml, /Coordination &amp; Conflict Agent/);
    assert.match(agtHtml, /Run Orchestration Cycle/);
  });

  it('5. Renders Page 7 (Analytics & Impact) & Page 8 (Disaster Simulator)', () => {
    const anaHtml = renderToStaticMarkup(<AnalyticsPage analytics={MOCK_ANALYTICS} />);
    assert.match(anaHtml, /Analytics &amp; Impact Comparison/);
    assert.match(anaHtml, /Average Response Time/);
    assert.match(anaHtml, /Vulnerable Population Served/);
    assert.match(anaHtml, /GET \/api\/analytics\/comparison/);

    const evts: EventLogRecord[] = MOCK_DASHBOARD.recentEvents;
    const simHtml = renderToStaticMarkup(
      <SimulatorPage
        dashboard={MOCK_DASHBOARD}
        allEvents={evts}
        busyAction={null}
        onLaunchScenario={noopAsync}
        onControl={noopAsync}
        onOverrideWeather={noopAsync}
        onUpdateRoad={noopAsync}
        onStressTest={noopAsync}
        onOpenSos={noop}
      />
    );
    assert.match(simHtml, /Disaster Simulator/);
    assert.match(simHtml, /Coastal Cyclone/);
    assert.match(simHtml, /Metro Earthquake &amp; Grid Outage/);
    assert.match(simHtml, /Flash Flood Valley/);
    assert.match(simHtml, /Step Forward \(\+1\)/);
  });

  it('6. Includes responsive media breakpoints for tablet and mobile viewports in styles.css', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../styles.css'), 'utf8');
    assert.match(css, /@media \(max-width: 1100px\)/);
    assert.match(css, /@media \(max-width: 820px\)/);
  });

  it('7. Stage 2 Tactical Map resolves marker collisions, builds selectable routes, and renders Route Inspector cleanly', () => {
    const overlapping = resolveMarkerCollisions([
      { id: 'a', item: 'A', x: 200, y: 200 },
      { id: 'b', item: 'B', x: 200, y: 200 },
    ]);
    assert.equal(overlapping[0]!.wasOffset, false);
    assert.equal(overlapping[1]!.wasOffset, true);
    assert.ok(
      Math.hypot(overlapping[1]!.x - overlapping[0]!.x, overlapping[1]!.y - overlapping[0]!.y) >= 28
    );

    const routes = buildSelectableRoutes({
      dispatches: MOCK_DASHBOARD.dispatches,
      proposals: MOCK_DASHBOARD.proposals,
      incidents: MOCK_DASHBOARD.incidents,
      vehicles: MOCK_DASHBOARD.vehicles,
    });
    assert.ok(routes.length >= 2);
    const proposed = routes.find((r) => r.variant === 'proposed')!;
    assert.ok(proposed);

    const inspectorHtml = renderToStaticMarkup(
      <MapInspector
        dashboard={MOCK_DASHBOARD}
        selection={{ kind: 'route', item: proposed }}
        routes={routes}
        onSelectRoute={noop}
        onClose={noop}
      />
    );
    assert.match(inspectorHtml, /Routing Agent Explanation/);
    assert.match(inspectorHtml, /Excluded blocked Harbor Causeway/);
    assert.match(inspectorHtml, /Not modeled/);
  });
});
