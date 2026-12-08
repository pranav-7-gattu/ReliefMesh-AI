import type { ReactNode } from 'react';

export type KpiTone = 'neutral' | 'blue' | 'red' | 'amber' | 'green';

interface KpiStatCardProps {
  label: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  tone?: KpiTone;
  onClick?: () => void;
}

export function KpiStatCard({
  label,
  value,
  note,
  icon,
  tone = 'neutral',
  onClick,
}: KpiStatCardProps) {
  const content = (
    <>
      <div className="kpi-card-top">
        <span className="kpi-label">{label}</span>
        <span className={`kpi-icon tone-${tone}`} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className={`kpi-value tone-text-${tone}`}>{value}</div>
      <div className="kpi-note">{note}</div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" className="kpi-card kpi-card-interactive" onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className="kpi-card">{content}</div>;
}
