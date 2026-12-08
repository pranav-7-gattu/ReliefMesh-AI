export type SimulationStatus = 'idle' | 'running' | 'paused';

export type ScenarioType =
  | 'coastal_cyclone'
  | 'urban_earthquake'
  | 'flash_flood_valley';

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
  weights: {
    severity: number;
    population: number;
    vulnerable: number;
    waitTime: number;
    resourceFit: number;
  };
  totalScore: number;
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
