import type { ReactNode } from 'react';

interface SectionCardProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function SectionCard({
  title,
  subtitle,
  headerRight,
  children,
  className = '',
}: SectionCardProps) {
  return (
    <section className={`card ${className}`.trim()}>
      <div className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
        {headerRight && <div className="card-header-actions">{headerRight}</div>}
      </div>
      {children}
    </section>
  );
}
