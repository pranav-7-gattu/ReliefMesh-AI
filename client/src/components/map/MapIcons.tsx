import type { IncidentSeverity, VehicleType } from '@reliefmesh/shared';

export function IncidentPinSvg({
  severity,
  resolved,
  selected,
  x,
  y,
}: {
  severity: IncidentSeverity;
  resolved: boolean;
  selected: boolean;
  x: number;
  y: number;
}) {
  const fill = resolved
    ? '#15803d'
    : severity === 'P1'
      ? '#dc2626'
      : severity === 'P2'
        ? '#ea580c'
        : severity === 'P3'
          ? '#d97706'
          : '#1a73e8';

  return (
    <g transform={`translate(${x}, ${y})`}>
      {severity === 'P1' && !resolved && (
        <circle r="17" fill="rgba(220, 38, 38, 0.14)" stroke="rgba(220, 38, 38, 0.35)" strokeWidth="1" />
      )}
      {selected && (
        <circle r="18" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeDasharray="3 2" />
      )}
      {/* Google Maps-style teardrop pin */}
      <path
        d="M0 14 C-6 6, -12 1, -12 -5 A12 12 0 1 1 12 -5 C12 1, 6 6, 0 14 Z"
        fill={fill}
        stroke="#ffffff"
        strokeWidth="2"
      />
      <text
        x="0"
        y="-2.5"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="8.5"
        fontWeight="800"
      >
        {resolved ? 'OK' : severity}
      </text>
    </g>
  );
}

export function CartographicVehicleMarker({
  unitType,
  callsign,
  active,
  selected,
  x,
  y,
}: {
  unitType: VehicleType;
  callsign: string;
  active: boolean;
  selected: boolean;
  x: number;
  y: number;
}) {
  const ringColor = active ? '#15803d' : '#1a73e8';
  const badgeBg = '#ffffff';

  return (
    <g transform={`translate(${x}, ${y})`}>
      {selected && <circle r="16" fill="none" stroke="#0f172a" strokeWidth="2.2" />}
      <circle r="12.5" fill={badgeBg} stroke={ringColor} strokeWidth="2.4" />
      {unitType === 'ambulance' && (
        <path d="M-4.5 0h9M0 -4.5v9" stroke="#dc2626" strokeWidth="2.3" strokeLinecap="round" />
      )}
      {unitType === 'rescue_truck' && (
        <g>
          <rect x="-5.5" y="-4" width="11" height="7.5" rx="1.5" fill="#1a73e8" />
          <path d="M-3 -1.5h6M-3 1h6" stroke="#ffffff" strokeWidth="1.2" />
        </g>
      )}
      {unitType === 'fire_engine' && (
        <path d="M0 -6C2.5 -2.5 5 0 5 3a5 5 0 0 1-10 0c0-3 2.5-5.5 5-9z" fill="#ea580c" />
      )}
      {unitType === 'supply_van' && (
        <g>
          <rect x="-5.5" y="-4" width="11" height="8" rx="1.5" fill="#15803d" />
          <path d="M-5.5 -1h11M0 -4v8" stroke="#ffffff" strokeWidth="1.2" />
        </g>
      )}
      {unitType === 'boat' && (
        <g>
          <path d="M-6.5 1l2.2 3.5h8.6L6.5 1h-13z" fill="#0284c7" />
          <path d="M0 -5v6M0 -5l4 3.2H0" fill="#0284c7" stroke="#0284c7" strokeWidth="1.2" />
        </g>
      )}
      {unitType === 'drone' && (
        <g stroke="#b45309" strokeWidth="1.7" strokeLinecap="round">
          <path d="M-4.5 -4.5l9 9M4.5 -4.5l-9 9" />
          <circle cx="-4.5" cy="-4.5" r="1.8" fill="#fef3c7" />
          <circle cx="4.5" cy="-4.5" r="1.8" fill="#fef3c7" />
          <circle cx="-4.5" cy="4.5" r="1.8" fill="#fef3c7" />
          <circle cx="4.5" cy="4.5" r="1.8" fill="#fef3c7" />
        </g>
      )}
      {/* Clean white pill callsign label */}
      <rect
        x="-22"
        y="14"
        width="44"
        height="13"
        rx="4"
        fill="#ffffff"
        stroke="#cbd5e1"
        strokeWidth="0.9"
      />
      <text
        x="0"
        y="23"
        textAnchor="middle"
        fill="#0f172a"
        fontSize="8.2"
        fontWeight="700"
      >
        {callsign}
      </text>
    </g>
  );
}

export function ShelterMarkerSvg({
  name,
  occPct,
  status,
  selected,
  x,
  y,
}: {
  name: string;
  occPct: number;
  status: string;
  selected: boolean;
  x: number;
  y: number;
}) {
  const stroke =
    status === 'full' || status === 'offline'
      ? '#dc2626'
      : status === 'near_capacity'
        ? '#b45309'
        : '#15803d';

  return (
    <g transform={`translate(${x}, ${y})`}>
      {selected && <circle r="17" fill="none" stroke="#0f172a" strokeWidth="2" />}
      <polygon
        points="0,-12 12,-3 9,10 -9,10 -12,-3"
        fill="#ffffff"
        stroke={stroke}
        strokeWidth="2.2"
      />
      <path d="M0 -4v7M-3.5 -0.5h7" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
      <rect x="-34" y="12" width="68" height="13" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
      <text x="0" y="21" textAnchor="middle" fill="#0f172a" fontSize="8" fontWeight="600">
        {name.split(' ')[0]} ({occPct}%)
      </text>
    </g>
  );
}

export function DepotMarkerSvg({
  selected,
  x,
  y,
}: {
  selected: boolean;
  x: number;
  y: number;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      {selected && <circle r="16" fill="none" stroke="#0f172a" strokeWidth="2" />}
      <rect x="-10" y="-10" width="20" height="20" rx="4" fill="#eef2ff" stroke="#4338ca" strokeWidth="2" />
      <path d="M-5 -2h10v6.5h-10zM-5 -2l5-3.5 5 3.5" fill="none" stroke="#4338ca" strokeWidth="1.5" />
      <rect x="-19" y="12" width="38" height="12" rx="3.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
      <text x="0" y="20.5" textAnchor="middle" fill="#312e81" fontSize="7.8" fontWeight="700">
        Depot
      </text>
    </g>
  );
}
