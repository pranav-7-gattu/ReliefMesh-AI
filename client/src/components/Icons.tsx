import type { VehicleType } from '@reliefmesh/shared';

export function BrandLogo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <rect x="1.5" y="1.5" width="27" height="27" rx="6.5" fill="#1a73e8" />
      <path d="M15 7.5v15M7.5 15h15" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="8" cy="8" r="1.6" fill="#bfdbfe" />
      <circle cx="22" cy="8" r="1.6" fill="#bfdbfe" />
      <circle cx="8" cy="22" r="1.6" fill="#bfdbfe" />
      <circle cx="22" cy="22" r="1.6" fill="#bfdbfe" />
    </svg>
  );
}

export function VehicleSymbolSvg({
  unitType,
  x = 0,
  y = 0,
  color = '#38bdf8',
}: {
  unitType: VehicleType;
  x?: number;
  y?: number;
  color?: string;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <circle r="11" fill="#0b1320" stroke={color} strokeWidth="1.8" />
      {unitType === 'ambulance' && (
        <path d="M-4 0h8M0 -4v8" stroke="#f87171" strokeWidth="2.1" strokeLinecap="round" />
      )}
      {unitType === 'rescue_truck' && (
        <rect x="-5" y="-4" width="10" height="8" rx="1.5" fill="none" stroke={color} strokeWidth="1.8" />
      )}
      {unitType === 'fire_engine' && (
        <path d="M0 -5l4 8H-4l4-8z" fill="#fb923c" />
      )}
      {unitType === 'supply_van' && (
        <path d="M-5 -3h10v6H-5zM-5 0h10" stroke="#34d399" strokeWidth="1.5" fill="none" />
      )}
      {unitType === 'boat' && (
        <path d="M-6 1l2 3h8l2-3H-6zM0 -4v5" stroke="#38bdf8" strokeWidth="1.6" fill="none" />
      )}
      {unitType === 'drone' && (
        <path d="M-5 -5l10 10M5 -5L-5 5" stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round" />
      )}
    </g>
  );
}

export function KpiIcon({ kind }: {
  kind: 'incidents' | 'critical' | 'vehicles' | 'dispatches' | 'approvals' | 'population' | 'shelter';
}) {
  const s = 'currentColor';
  switch (kind) {
    case 'incidents':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2L1.5 13.5h13L8 2z" stroke={s} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 6.5v3M8 11.4v.4" stroke={s} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'critical':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={s} strokeWidth="1.5" />
          <path d="M8 5v3.8M8 11v.4" stroke={s} strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'vehicles':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.5" y="4" width="9" height="7" rx="1" stroke={s} strokeWidth="1.5" />
          <path d="M10.5 6h2.5l1.5 2v3h-4" stroke={s} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="4.5" cy="12.2" r="1.2" stroke={s} strokeWidth="1.3" />
          <circle cx="12" cy="12.2" r="1.2" stroke={s} strokeWidth="1.3" />
        </svg>
      );
    case 'dispatches':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2.5 12.5L13.5 8 2.5 3.5l2 4.5-2 4.5z" stroke={s} strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'approvals':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 1.8l5 2v4c0 3.2-2.1 5.4-5 6.4-2.9-1-5-3.2-5-6.4v-4l5-2z" stroke={s} strokeWidth="1.4" />
          <path d="M5.7 8.1l1.6 1.6 3-3.2" stroke={s} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'population':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="6" cy="5.5" r="2.2" stroke={s} strokeWidth="1.4" />
          <path d="M2.2 13c.4-2 2-3.2 3.8-3.2s3.4 1.2 3.8 3.2" stroke={s} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="11.4" cy="6.2" r="1.6" stroke={s} strokeWidth="1.3" />
          <path d="M11.4 9.8c1.4 0 2.6.9 2.9 2.5" stroke={s} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2 7.5L8 2.5l6 5v6H2v-6z" stroke={s} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 6.5v4M6 8.5h4" stroke={s} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

export function NavIcon({ name }: { name: string }) {
  const stroke = 'currentColor';
  switch (name) {
    case 'command':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="5" height="5" rx="1" stroke={stroke} strokeWidth="1.4" />
          <rect x="9" y="2" width="5" height="5" rx="1" stroke={stroke} strokeWidth="1.4" />
          <rect x="2" y="9" width="5" height="5" rx="1" stroke={stroke} strokeWidth="1.4" />
          <rect x="9" y="9" width="5" height="5" rx="1" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );
    case 'map':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2 3.5l4-1.5 4 1.5 4-1.5v10.5l-4 1.5-4-1.5-4 1.5V3.5z" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );
    case 'incidents':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2L1.5 13.5h13L8 2z" stroke={stroke} strokeWidth="1.4" />
          <path d="M8 6.5v3M8 11.5v.5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'dispatch':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.5" y="4" width="9" height="7" rx="1" stroke={stroke} strokeWidth="1.4" />
          <path d="M10.5 6h2.5l1.5 2v3h-4" stroke={stroke} strokeWidth="1.4" />
          <circle cx="4.5" cy="12" r="1.3" stroke={stroke} strokeWidth="1.3" />
          <circle cx="12" cy="12" r="1.3" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
    case 'shelters':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2 7.5L8 2.5l6 5v6H2v-6z" stroke={stroke} strokeWidth="1.4" />
          <path d="M8 6.5v4M6 8.5h4" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'agents':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="3" r="1.7" stroke={stroke} strokeWidth="1.3" />
          <circle cx="3" cy="12" r="1.7" stroke={stroke} strokeWidth="1.3" />
          <circle cx="13" cy="12" r="1.7" stroke={stroke} strokeWidth="1.3" />
          <path d="M7 4.5L4 10.5M9 4.5l3 6M4.7 12h6.6" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
    case 'analytics':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2.5 13.5h11M4 11V7M8 11V4M12 11V6" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke={stroke} strokeWidth="1.4" />
          <path d="M6.5 5.5l4.5 2.5-4.5 2.5V5.5z" fill={stroke} />
        </svg>
      );
  }
}
