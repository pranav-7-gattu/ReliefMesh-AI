import type { VehicleType } from '@reliefmesh/shared';

export function BrandLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="6" fill="#0f1724" stroke="#38bdf8" strokeWidth="1.6" />
      <path d="M14 7v14M7 14h14" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
      <circle cx="8.5" cy="8.5" r="1.5" fill="#38bdf8" />
      <circle cx="19.5" cy="8.5" r="1.5" fill="#38bdf8" />
      <circle cx="8.5" cy="19.5" r="1.5" fill="#38bdf8" />
      <circle cx="19.5" cy="19.5" r="1.5" fill="#38bdf8" />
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
