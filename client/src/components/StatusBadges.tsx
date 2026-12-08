import type {
  HazardLevel,
  IncidentSeverity,
  RoadCondition,
  ShelterStatus,
} from '@reliefmesh/shared';

export function SimulatedBadge({ label = 'SIMULATED ENVIRONMENT' }: { label?: string }) {
  return <span className="badge badge-sim">{label}</span>;
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const cls =
    severity === 'P1'
      ? 'badge-red'
      : severity === 'P2'
        ? 'badge-orange'
        : severity === 'P3'
          ? 'badge-amber'
          : 'badge-cyan';
  return <span className={`badge ${cls}`}>{severity}</span>;
}

export function HazardBadge({ level }: { level: HazardLevel }) {
  const cls =
    level === 'severe'
      ? 'badge-red'
      : level === 'high'
        ? 'badge-orange'
        : level === 'moderate'
          ? 'badge-amber'
          : 'badge-green';
  return <span className={`badge ${cls}`}>{level.toUpperCase()}</span>;
}

export function RoadConditionBadge({ condition }: { condition: RoadCondition }) {
  const cls =
    condition === 'blocked'
      ? 'badge-red'
      : condition === 'flooded'
        ? 'badge-orange'
        : condition === 'congested'
          ? 'badge-amber'
          : 'badge-green';
  return <span className={`badge ${cls}`}>{condition.toUpperCase()}</span>;
}

export function ShelterStatusBadge({ status }: { status: ShelterStatus }) {
  const cls =
    status === 'full' || status === 'offline'
      ? 'badge-red'
      : status === 'near_capacity'
        ? 'badge-amber'
        : 'badge-green';
  return <span className={`badge ${cls}`}>{status.replace('_', ' ').toUpperCase()}</span>;
}

export function GenericStatusBadge({ value }: { value: string }) {
  const lower = value.toLowerCase();
  const cls =
    lower === 'resolved' || lower === 'completed' || lower === 'approved' || lower === 'available' || lower === 'online'
      ? 'badge-green'
      : lower === 'pending_approval' || lower === 'paused' || lower === 'proposed' || lower === 'degraded'
        ? 'badge-amber'
        : lower === 'rejected' || lower === 'expired' || lower === 'cancelled' || lower === 'outage' || lower === 'offline'
          ? 'badge-red'
          : 'badge-cyan';
  return <span className={`badge ${cls}`}>{value.replace(/_/g, ' ').toUpperCase()}</span>;
}
