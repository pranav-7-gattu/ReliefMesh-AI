import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  AnalyticsComparisonResponse,
  DashboardSnapshotResponse,
  EventLogRecord,
  HealthResponse,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  PipelineRunResult,
  RoadCondition,
  ScenarioType,
  ShelterStatus,
  SimulationRecord,
} from '@reliefmesh/shared';
import { buildApiUrl } from './apiUrl';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(buildApiUrl(url), {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error: { code?: string; message?: string; details?: unknown } }).error
        : null;
    throw new ApiError(
      res.status,
      errObj?.code ?? `HTTP_${res.status}`,
      errObj?.message ?? `Request failed with HTTP ${res.status}`,
      errObj?.details
    );
  }

  return parsed as T;
}

export const reliefClient = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  getSimulations(): Promise<{
    simulations: SimulationRecord[];
    availablePresets: Array<{ scenarioType: ScenarioType; label: string }>;
    isSimulated: true;
  }> {
    return requestJson('/api/simulations');
  },

  createSimulation(payload: {
    scenarioType: ScenarioType;
    name?: string;
  }): Promise<{ simulation: SimulationRecord; isSimulated: true }> {
    return requestJson('/api/simulations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  controlSimulation(
    simulationId: string,
    payload: {
      action: 'start' | 'pause' | 'resume' | 'step' | 'reset' | 'set_speed';
      speedMultiplier?: 1 | 2 | 5;
    }
  ): Promise<{ simulation: SimulationRecord }> {
    return requestJson(`/api/simulations/${encodeURIComponent(simulationId)}/control`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  runStressTest(simulationId: string, count = 2): Promise<{ createdIncidentIds: string[]; pipelineResult: PipelineRunResult }> {
    return requestJson(`/api/simulations/${encodeURIComponent(simulationId)}/stress-test`, {
      method: 'POST',
      body: JSON.stringify({ count }),
    });
  },

  getDashboard(simulationId?: string): Promise<DashboardSnapshotResponse> {
    const qs = simulationId ? `?simulationId=${encodeURIComponent(simulationId)}` : '';
    return requestJson(`/api/dashboard${qs}`);
  },

  createIncident(payload: {
    simulationId: string;
    sectorId: string;
    title: string;
    description: string;
    category: IncidentCategory;
    severity: IncidentSeverity;
    peopleAffected: number;
    vulnerableAffected: number;
    casualtiesEst: number;
  }): Promise<{ incident: unknown; pipelineResult: PipelineRunResult }> {
    return requestJson('/api/incidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateIncident(
    incidentId: string,
    payload: { status?: IncidentStatus; severity?: IncidentSeverity; description?: string }
  ): Promise<{ incident: unknown }> {
    return requestJson(`/api/incidents/${encodeURIComponent(incidentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  approveProposal(proposalId: string, reviewedBy = 'human_dispatcher'): Promise<{
    proposalId: string;
    dispatchId: string;
    status: 'approved';
  }> {
    return requestJson(`/api/proposals/${encodeURIComponent(proposalId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reviewedBy }),
    });
  },

  rejectProposal(
    proposalId: string,
    reason: string,
    reviewedBy = 'human_dispatcher'
  ): Promise<{ proposalId: string; status: 'rejected' }> {
    return requestJson(`/api/proposals/${encodeURIComponent(proposalId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reviewedBy, reason, rerunAgents: true }),
    });
  },

  createManualDispatch(payload: {
    simulationId: string;
    incidentId: string;
    vehicleId: string;
    shelterId?: string | null;
    approvedBy?: string;
  }): Promise<{ dispatchId: string; safetyExplanation: string }> {
    return requestJson('/api/dispatches', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRoad(
    roadId: string,
    payload: { condition: RoadCondition; blockageReason?: string | null }
  ): Promise<{ road: unknown; pipelineResult: PipelineRunResult }> {
    return requestJson(`/api/roads/${encodeURIComponent(roadId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  overrideWeather(payload: {
    simulationId: string;
    sectorId: string;
    condition: string;
    windKph: number;
    rainfallMmHr: number;
    floodDepthM: number;
    visibilityKm: number;
  }): Promise<{ pipelineResult: PipelineRunResult }> {
    return requestJson('/api/weather/override', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateShelter(
    shelterId: string,
    payload: {
      occupancyCurrent?: number;
      medicalBedsUsed?: number;
      waterPct?: number;
      powerPct?: number;
      status?: ShelterStatus;
    }
  ): Promise<{ shelter: unknown }> {
    return requestJson(`/api/shelters/${encodeURIComponent(shelterId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  allocateSupplies(payload: {
    simulationId: string;
    depotId: string;
    targetShelterId: string;
    foodUnits: number;
    waterUnits: number;
    medicalKits: number;
    generatorUnits: number;
  }): Promise<{ depot: unknown; shelter: unknown }> {
    return requestJson('/api/supplies/allocate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAgentDecisions(simulationId: string, agentName?: string, limit = 80): Promise<{
    decisions: AgentDecisionRecord[];
  }> {
    const params = new URLSearchParams({ simulationId, limit: String(limit) });
    if (agentName) params.set('agentName', agentName);
    return requestJson(`/api/agents/decisions?${params.toString()}`);
  },

  getActionPlans(simulationId: string, limit = 15): Promise<{
    actionPlans: ActionPlanRecord[];
  }> {
    return requestJson(`/api/agents/action-plans?simulationId=${encodeURIComponent(simulationId)}&limit=${limit}`);
  },

  runAgentCycle(simulationId: string): Promise<PipelineRunResult> {
    return requestJson('/api/agents/run-cycle', {
      method: 'POST',
      body: JSON.stringify({ simulationId }),
    });
  },

  getAnalyticsComparison(simulationId: string): Promise<AnalyticsComparisonResponse> {
    return requestJson(`/api/analytics/comparison?simulationId=${encodeURIComponent(simulationId)}`);
  },

  getEvents(simulationId: string, limit = 80): Promise<{ events: EventLogRecord[] }> {
    return requestJson(`/api/events?simulationId=${encodeURIComponent(simulationId)}&limit=${limit}`);
  },
};
