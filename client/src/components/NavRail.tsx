import { NavIcon } from './Icons';

export type PageId =
  | 'command'
  | 'map'
  | 'incidents'
  | 'dispatch'
  | 'shelters'
  | 'agents'
  | 'analytics'
  | 'simulator';

export const PAGES: Array<{ id: PageId; label: string }> = [
  { id: 'command', label: 'Command Centre' },
  { id: 'map', label: 'Live Tactical Map' },
  { id: 'incidents', label: 'Incident Management' },
  { id: 'dispatch', label: 'Fleet & Dispatch' },
  { id: 'shelters', label: 'Inventory & Shelters' },
  { id: 'agents', label: 'AI Agent Control Room' },
  { id: 'analytics', label: 'Analytics & Impact' },
  { id: 'simulator', label: 'Disaster Simulator' },
];

interface NavRailProps {
  activePage: PageId;
  openIncidentsCount: number;
  pendingProposalsCount: number;
  onNavigate: (page: PageId) => void;
}

export function NavRail({
  activePage,
  openIncidentsCount,
  pendingProposalsCount,
  onNavigate,
}: NavRailProps) {
  return (
    <nav className="nav-rail" aria-label="Primary navigation">
      {PAGES.map((p) => {
        const badgeCount =
          p.id === 'incidents'
            ? openIncidentsCount
            : p.id === 'dispatch'
              ? pendingProposalsCount
              : null;

        return (
          <button
            key={p.id}
            type="button"
            className={`nav-item ${activePage === p.id ? 'active' : ''}`}
            onClick={() => onNavigate(p.id)}
            aria-current={activePage === p.id ? 'page' : undefined}
          >
            <span className="nav-item-left">
              <NavIcon name={p.id} />
              <span>{p.label}</span>
            </span>
            {badgeCount !== null && badgeCount > 0 && (
              <span className={`nav-count ${p.id === 'dispatch' ? 'warn' : ''}`}>
                {badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
