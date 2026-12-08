import type {
  AgentName,
  ConflictResolutionItem,
  DispatchProposalRecord,
  IncidentRecord,
  RoadSegmentRecord,
  RouteEvaluation,
  SectorRecord,
  ShelterRecord,
  SupplyAllocation,
  SupplyDepotRecord,
  VehicleRecord,
  WeatherSnapshotRecord,
} from '@reliefmesh/shared';

export interface CandidateProposal {
  incidentId: string;
  vehicleId: string;
  shelterId: string | null;
  supplyAllocation: SupplyAllocation | null;
  routeEval: RouteEvaluation;
  priorityScore: number;
  matchScore: number;
  rationale: string;
}

export interface ShelterRecommendation {
  shelterId: string;
  shelterName: string;
  status: 'open' | 'near_capacity' | 'full' | 'offline';
  occupancyPct: number;
  availableBeds: number;
  recommendedAlternativeShelterId: string | null;
  recommendedAlternativeShelterName: string | null;
  reallocationNeeded: {
    waterUnits: number;
    foodUnits: number;
    medicalKits: number;
    generatorUnits: number;
  } | null;
}

export interface AgentDecisionDraft {
  agentName: AgentName;
  stageOrder: 1 | 2 | 3 | 4 | 5 | 6;
  targetType: string;
  targetId: string;
  decisionSummary: string;
  rationale: string;
  confidence: number;
  inputsJson: Record<string, unknown>;
  outputsJson: Record<string, unknown>;
}

export interface EventLogDraft {
  level: 'info' | 'warn' | 'critical';
  category: string;
  message: string;
  metadataJson: Record<string, unknown>;
}

export interface MeshContext {
  simulationId: string;
  cycleId: string;
  nowMs: number;
  nowIso: string;
  sectors: SectorRecord[];
  incidents: IncidentRecord[];
  roads: RoadSegmentRecord[];
  vehicles: VehicleRecord[];
  shelters: ShelterRecord[];
  depots: SupplyDepotRecord[];
  weather: WeatherSnapshotRecord[];
  existingProposals: DispatchProposalRecord[];
  activeDispatchIncidentIds: Set<string>;
  rejectedPairings: Set<string>; // `${incidentId}:${vehicleId}`
  routeEvaluations: Map<string, RouteEvaluation>;
  candidateProposals: CandidateProposal[];
  shelterRecommendations: ShelterRecommendation[];
  conflictsResolved: ConflictResolutionItem[];
  expiredProposalIds: string[];
  decisions: AgentDecisionDraft[];
  events: EventLogDraft[];
}
