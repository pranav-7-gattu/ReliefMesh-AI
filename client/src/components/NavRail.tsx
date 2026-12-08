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

export const PAGES: Array<{
  id: PageId;
  label: string;
  group: 'Operations' | 'Coordination & AI' | 'Simulation';
}> = [
  { id: 'command', label: 'Command Centre', group: 'Operations' },
  { id: 'map', label: 'Live Tactical Map', group: 'Operations' },
  { id: 'incidents', label: 'Incident Management', group: 'Operations' },
  { id: 'dispatch', label: 'Fleet & Dispatch', group: 'Coordination & AI' },
  { id: 'shelters', label: 'Inventory & Shelters', group: 'Coordination & AI' },
  { id: 'agents', label: 'AI Agent Control Room', group: 'Coordination & AI' },
  { id: 'analytics', label: 'Analytics & Impact', group: 'Simulation' },
  { id: 'simulator', label: 'Disaster Simulator', group: 'Simulation' },
];

const GROUPS: Array<'Operations' | 'Coordination & AI' | 'Simulation'> = [
  'Operations',
  'Coordination & AI',
  'Simulation',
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
      {GROUPS.map((group) => (
        <div key={group} style={{ display: 'contents' }}>
          <div className="nav-section-label">{group}</div>
          {PAGES.filter((p) => p.group === group).map((p) => {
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
        </div>
      ))}
    </nav>
  );
}
