import React from 'react';
import Link from '@docusaurus/Link';
import Icons from './icons';

export function Cards({ children, cols = 3 }) {
  return <div className={`pd-cards pd-cards--${cols}`}>{children}</div>;
}

export function Card({ title, icon = 'FileText', to, badge, children }) {
  const Icon = Icons[icon] || Icons.FileText;
  const external = /^https?:/.test(to || '');
  return (
    <Link className="pd-card" to={to}>
      <span className="pd-card__icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.75} />
      </span>
      <span className="pd-card__title">
        {title}
        {external && <Icons.ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />}
        {badge && <span className="pd-badge">{badge}</span>}
      </span>
      {children && <span className="pd-card__text">{children}</span>}
      <Icons.ArrowRight className="pd-card__arrow" size={16} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}
