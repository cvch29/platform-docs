import React from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import SearchBar from '@theme/SearchBar';
import { ArrowUpRight, LayoutDashboard, Network, FolderGit2 } from 'lucide-react';

const links = [
  { label: 'Estado de la plataforma', to: '/estado', Icon: LayoutDashboard, badge: 'Nuevo' },
  { label: 'Diagramas', to: '/empezar/diagramas', Icon: Network },
  { label: 'GitHub', to: 'https://github.com/{owner}', Icon: FolderGit2, external: true },
];

export default function SidebarHead() {
  const { siteConfig } = useDocusaurusContext();
  const logo = useBaseUrl('/img/logo.svg');
  return (
    <div className="pd-side">
      <Link to="/" className="pd-brand">
        <img src={logo} alt="" width="32" height="32" />
        <span className="pd-brand__text">
          <span className="pd-brand__title">{siteConfig.title}</span>
          <span className="pd-brand__meta">Documentación · main</span>
        </span>
      </Link>
      <div className="pd-search">
        <SearchBar />
      </div>
      <ul className="pd-quick">
        {links.map(({ label, to, Icon, badge, external }) => (
          <li key={label}>
            <Link to={to.replace('{owner}', siteConfig.organizationName)} className="pd-quick__link">
              <span className="pd-quick__icon" aria-hidden="true">
                <Icon size={15} strokeWidth={1.75} />
              </span>
              <span className="pd-quick__label">{label}</span>
              {badge && <span className="pd-badge">{badge}</span>}
              {external && <ArrowUpRight className="pd-quick__ext" size={14} strokeWidth={2} aria-hidden="true" />}
            </Link>
          </li>
        ))}
      </ul>
      <div className="pd-menu-label">Menú</div>
    </div>
  );
}
