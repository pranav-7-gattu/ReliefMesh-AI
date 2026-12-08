import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionPlanRecord,
  AgentDecisionRecord,
  AnalyticsComparisonResponse,
  DashboardSnapshotResponse,
  EventLogRecord,
  ScenarioType,
  SimulationRecord,
  StreamEventType,
} from '@reliefmesh/shared';
import { buildApiUrl } from '../api/apiUrl';
import { ApiError, reliefClient } from '../api/reliefClient';

export type SseStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

const STREAM_EVENTS: StreamEventType[] = [
  'connected',
  'simulation_tick',
  'simulation_status',
  'incident_created',
  'incident_updated',
  'hazard_changed',
  'road_changed',
  'weather_changed',
  'vehicle_moved',
  'proposals_created',
  'proposal_approved',
  'proposal_rejected',
  'dispatch_created',
  'dispatch_completed',
  'shelter_updated',
  'supply_allocated',
  'agent_decisions',
];

export function useReliefMesh() {
  const [simulations, setSimulations] = useState<SimulationRecord[]>([]);
  const [availablePresets, setAvailablePresets] = useState<
    Array<{ scenarioType: ScenarioType; label: string }>
  >([]);
  const [activeSimulationId, setActiveSimulationId] = useState<string | undefined>(undefined);
  const [dashboard, setDashboard] = useState<DashboardSnapshotResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsComparisonResponse | null>(null);
  const [actionPlans, setActionPlans] = useState<ActionPlanRecord[]>([]);
  const [allDecisions, setAllDecisions] = useState<AgentDecisionRecord[]>([]);
  const [allEvents, setAllEvents] = useState<EventLogRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<SseStatus>('connecting');
  const [lastSseEvent, setLastSseEvent] = useState<{ type: string; at: string } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const pendingRefreshRef = useRef<boolean>(false);
  const hasDashboardRef = useRef<boolean>(false);

  const pushToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAll = useCallback(
    async (simIdOverride?: string, silent = false) => {
      const targetSimId = simIdOverride ?? activeSimulationId;

      if (refreshInFlightRef.current) {
        pendingRefreshRef.current = true;
        return refreshInFlightRef.current;
      }

      if (!silent && !hasDashboardRef.current) setLoading(true);

      const task = (async () => {
        try {
          const [simList, dash] = await Promise.all([
            reliefClient.getSimulations(),
            reliefClient.getDashboard(targetSimId),
          ]);

          setSimulations(simList.simulations);
          setAvailablePresets(simList.availablePresets);
          setDashboard(dash);
          hasDashboardRef.current = true;

          const resolvedId = dash.simulation.id;
          if (activeSimulationId !== resolvedId) {
            setActiveSimulationId(resolvedId);
          }

          const [comp, plansRes, decRes, evtRes] = await Promise.all([
            reliefClient.getAnalyticsComparison(resolvedId),
            reliefClient.getActionPlans(resolvedId, 15),
            reliefClient.getAgentDecisions(resolvedId, undefined, 100),
            reliefClient.getEvents(resolvedId, 80),
          ]);

          setAnalytics(comp);
          setActionPlans(plansRes.actionPlans);
          setAllDecisions(decRes.decisions);
          setAllEvents(evtRes.events);
          setError(null);
        } catch (err) {
          const msg =
            err instanceof ApiError
              ? `${err.code}: ${err.message}`
              : err instanceof Error
                ? err.message
                : 'Failed to communicate with ReliefMesh backend.';
          setError(msg);
        } finally {
          setLoading(false);
          refreshInFlightRef.current = null;
          if (pendingRefreshRef.current) {
            pendingRefreshRef.current = false;
            void refreshAll(targetSimId, true);
          }
        }
      })();

      refreshInFlightRef.current = task;
      return task;
    },
    [activeSimulationId]
  );

  useEffect(() => {
    void refreshAll(activeSimulationId);
  }, [activeSimulationId]);

  // SSE subscription with graceful reconnect
  useEffect(() => {
    if (!activeSimulationId) return;

    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const scheduleRefresh = () => {
      if (debounceTimer) return;
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void refreshAll(activeSimulationId, true);
      }, 160);
    };

    const connect = () => {
      if (closed) return;
      setSseStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      source = new EventSource(buildApiUrl(`/api/stream?simulationId=${encodeURIComponent(activeSimulationId)}`));

      source.onopen = () => {
        attempt = 0;
        setSseStatus('connected');
      };

      for (const evtType of STREAM_EVENTS) {
        source.addEventListener(evtType, () => {
          setLastSseEvent({ type: evtType, at: new Date().toISOString() });
          if (evtType !== 'connected') {
            scheduleRefresh();
          }
        });
      }

      source.onerror = () => {
        source?.close();
        if (closed) return;
        attempt += 1;
        setSseStatus(attempt >= 4 ? 'disconnected' : 'reconnecting');
        const backoff = Math.min(8000, 800 * attempt);
        reconnectTimer = setTimeout(connect, backoff);
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      source?.close();
    };
  }, [activeSimulationId, refreshAll]);

  const runAction = useCallback(
    async <T>(
      actionKey: string,
      fn: () => Promise<T>,
      successMsg?: string
    ): Promise<T | null> => {
      setBusyAction(actionKey);
      try {
        const res = await fn();
        await refreshAll(activeSimulationId, true);
        if (successMsg) pushToast('success', successMsg);
        return res;
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Operation failed';
        pushToast('error', msg);
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [activeSimulationId, pushToast, refreshAll]
  );

  const selectSimulation = useCallback(
    (simId: string) => {
      setActiveSimulationId(simId);
      void refreshAll(simId);
    },
    [refreshAll]
  );

  const launchScenario = useCallback(
    async (scenarioType: ScenarioType, name?: string) => {
      const created = await runAction(
        'create-sim',
        () => reliefClient.createSimulation({ scenarioType, name }),
        'Loaded new simulated disaster scenario.'
      );
      if (created?.simulation) {
        setActiveSimulationId(created.simulation.id);
        await refreshAll(created.simulation.id);
      }
    },
    [refreshAll, runAction]
  );

  return {
    simulations,
    availablePresets,
    activeSimulationId,
    selectSimulation,
    launchScenario,
    dashboard,
    analytics,
    actionPlans,
    allDecisions,
    allEvents,
    loading,
    busyAction,
    error,
    sseStatus,
    lastSseEvent,
    toasts,
    dismissToast,
    pushToast,
    refreshAll,
    runAction,
  };
}
