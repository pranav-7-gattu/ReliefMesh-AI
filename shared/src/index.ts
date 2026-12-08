export type SimulationStatus = 'idle' | 'running' | 'paused';

export type ScenarioType =
  | 'coastal_cyclone'
  | 'urban_earthquake'
  | 'flash_flood_valley';

export type HazardLevel = 'low' | 'moderate' | 'high' | 'severe';
export type PowerStatus = 'online' | 'degraded' | 'outage';
export type CommsStatus = 'online' | 'degraded' | 'offline';

export type IncidentCategory =
  | 'medical'
  | 'rescue'
  | 'fire'
  | 'flood'
  | 'utility'
  | 'supply';

export type IncidentSeverity = 'P1' | 'P2' | 'P3' | 'P4';

export type IncidentStatus =
  | 'open'
  | 'triaged'
  | 'proposed'
  | 'dispatched'
  | 'in_progress'
  | 'resolved';

export type RoadCondition = 'clear' | 'congested' | 'flooded' | 'blocked';

export type VehicleType =
  | 'ambulance'
  | 'rescue_truck'
  | 'fire_engine'
  | 'supply_van'
  | 'boat'
  | 'drone';

export type VehicleStatus =
  | 'available'
  | 'reserved'
  | 'en_route'
  | 'on_scene'
  | 'returning'
  | 'maintenance';

export type ShelterStatus = 'open' | 'near_capacity' | 'full' | 'offline';

export type ProposalStatus =
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'superseded'
  | 'expired';

export type DispatchStatus = 'en_route' | 'arrived' | 'completed' | 'cancelled';

export type AgentName =
  | 'PriorityAgent'
  | 'HazardAgent'
  | 'RoutingAgent'
  | 'DispatchAgent'
  | 'ShelterAgent'
  | 'CoordinationAgent';

export interface PriorityBreakdown {
  severityScore: number;
  populationScore: number;
  vulnerableScore: number;
  waitTimeScore: number;
  resourceFitScore: number;
  fairnessBoostApplied: boolean;
  weights: {
    severity: number;
    population: number;
    vulnerable: number;
    waitTime: number;
    resourceFit: number;
  };
  totalScore: number;
}

export interface SectorRecord {
  id: string;
  simulationId: string;
  code: string;
  name: string;
  gridX: number;
  gridY: number;
  populationEst: number;
  vulnerablePopEst: number;
  hazardLevel: HazardLevel;
  powerStatus: PowerStatus;
  commsStatus: CommsStatus;
  isSimulated: boolean;
}

export interface IncidentRecord {
  id: string;
  simulationId: string;
  sectorId: string;
  title: string;
  description: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  peopleAffected: number;
  vulnerableAffected: number;
  casualtiesEst: number;
  priorityScore: number;
  priorityBreakdown: PriorityBreakdown | null;
  posX: number;
  posY: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface RoadSegmentRecord {
  id: string;
  simulationId: string;
  fromSectorId: string;
  toSectorId: string;
  name: string;
  condition: RoadCondition;
  baseTimeMin: number;
  floodSeverity: number;
  envRisk: number;
  blockageReason: string | null;
  isSimulated: boolean;
  updatedAt: string;
}

export interface VehicleRecord {
  id: string;
  simulationId: string;
  callsign: string;
  unitType: VehicleType;
  status: VehicleStatus;
  currentSectorId: string;
  posX: number;
  posY: number;
  capacity: number;
  fuelPct: number;
  assignedIncidentId: string | null;
  route: RoutePath | null;
  isSimulated: boolean;
  updatedAt: string;
}

export interface ShelterRecord {
  id: string;
  simulationId: string;
  sectorId: string;
  name: string;
  status: ShelterStatus;
  capacityTotal: number;
  occupancyCurrent: number;
  medicalBedsTotal: number;
  medicalBedsUsed: number;
  waterPct: number;
  powerPct: number;
  posX: number;
  posY: number;
  updatedAt: string;
}

export interface SupplyDepotRecord {
  id: string;
  simulationId: string;
  sectorId: string;
  name: string;
  foodUnits: number;
  waterUnits: number;
  medicalKits: number;
  generatorUnits: number;
  updatedAt: string;
}

export interface WeatherSnapshotRecord {
  id: string;
  simulationId: string;
  sectorId: string;
  condition: string;
  windKph: number;
  rainfallMmHr: number;
  floodDepthM: number;
  visibilityKm: number;
  severityIndex: number;
  isSimulated: boolean;
  recordedAt: string;
}

export interface RouteStep {
  fromSectorId: string;
  toSectorId: string;
  roadSegmentId: string | null;
  roadName: string;
  condition: RoadCondition | 'aerial';
  estimatedTimeMin: number;
  edgeRisk: number;
}

export interface RoutePath {
  mode: 'ground' | 'boat' | 'drone';
  sectorIds: string[];
  steps: RouteStep[];
  totalTimeMin: number;
  totalRiskScore: number;
  isFeasible: boolean;
}

export interface RouteEvaluation {
  safestRoute: RoutePath;
  fastestAlternative: RoutePath | null;
  safetyExplanation: string;
}

export interface SupplyAllocation {
  depotId: string;
  depotName: string;
  foodUnits: number;
  waterUnits: number;
  medicalKits: number;
  generatorUnits: number;
}

export interface DispatchProposalRecord {
  id: string;
  simulationId: string;
  cycleId: string;
  incidentId: string;
  vehicleId: string;
  shelterId: string | null;
  supplyAllocation: SupplyAllocation | null;
  selectedRoute: RoutePath;
  alternativeRoute: RoutePath | null;
  etaMin: number;
  routeRiskScore: number;
  safetyExplanation: string;
  priorityScore: number;
  status: ProposalStatus;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ConflictResolutionItem {
  conflictType:
    | 'vehicle_contention'
    | 'supply_shortage'
    | 'shelter_overflow'
    | 'blocked_route_invalidated'
    | 'stale_proposal_expired';
  resourceId: string;
  winningIncidentId: string | null;
  affectedIncidentIds: string[];
  resolution: string;
}

export interface ActionPlanRecord {
  id: string;
  simulationId: string;
  cycleId: string;
  summary: string;
  conflictsDetectedCount: number;
  conflictsResolved: ConflictResolutionItem[];
  proposalsCreatedCount: number;
  isSimulated: boolean;
  createdAt: string;
}

export interface AgentDecisionRecord {
  id: string;
  simulationId: string;
  cycleId: string;
  agentName: AgentName;
  stageOrder: number;
  targetType: string;
  targetId: string;
  decisionSummary: string;
  rationale: string;
  confidence: number;
  inputsJson: Record<string, unknown>;
  outputsJson: Record<string, unknown>;
  isSimulated: boolean;
  createdAt: string;
}

export interface PipelineRunResult {
  cycleId: string;
  simulationId: string;
  incidentsEvaluated: number;
  proposalsCreated: DispatchProposalRecord[];
  expiredProposalIds: string[];
  conflictsResolved: ConflictResolutionItem[];
  actionPlan: ActionPlanRecord;
  decisionsCount: number;
  isSimulated: true;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  runtime: string;
  database: {
    engine: 'node:sqlite';
    walMode: boolean;
    foreignKeys: boolean;
    migrationsApplied: number;
    simulationCount: number;
  };
  simulationLabel: 'SIMULATED_ENVIRONMENT';
  timestamp: string;
}
