import React from 'react';
import Link from '@docusaurus/Link';
import { useHistory } from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { ArrowRight, Search } from 'lucide-react';
import estado from '@site/src/data/estado.json';
import versions from '@site/src/data/tool-versions.json';
import repos from '@site/repos.json';
import novedades from '@site/src/data/novedades.json';

export function Hero() {
  const history = useHistory();
  const searchPage = useBaseUrl('/search');
  const openSearch = () => {
    const input = Array.from(document.querySelectorAll('.navbar__search-input')).find((el) => el.offsetParent !== null);
    if (input) input.focus();
    else history.push(searchPage);
  };
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <section className="pd-hero">
      <div className="pd-hero__grid" aria-hidden="true" />
      <span className="pd-hero__eyebrow">Plataforma DevSecOps · v4</span>
      <h1 className="pd-hero__title">Documentación de plataforma</h1>
      <p className="pd-hero__lead">
        Cómo funciona la plataforma CI/CD, cómo escribir los values de un microservicio, cómo se operan y actualizan las herramientas de AKS y cómo entran los workflows a Azure.
      </p>
      <div className="pd-hero__actions">
        <button type="button" className="pd-hero__search" onClick={openSearch}>
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Buscar en la documentación</span>
          <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <Link className="pd-btn pd-btn--primary" to="/apps">
          Values de aplicaciones
          <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
        </Link>
        <Link className="pd-btn" to="/herramientas/manual-upgrade">
          Manual de upgrade
        </Link>
      </div>
    </section>
  );
}

export function Stats() {
  const pending = versions.tools.filter((t) => ['major', 'minor', 'patch'].includes(t.diff)).length;
  const items = [
    { label: 'Clústeres AKS', value: estado.clusters.length, to: '/estado' },
    { label: 'Charts de herramientas', value: versions.tools.length, to: '/herramientas/versiones' },
    { label: 'Con versión nueva', value: pending, to: '/herramientas/versiones' },
    { label: 'Repositorios documentados', value: repos.repos.length, to: '/repos' },
  ];
  return (
    <div className="pd-kpis pd-kpis--home">
      {items.map((i) => (
        <Link key={i.label} className="pd-kpi" to={i.to}>
          <span className="pd-kpi__value">{i.value}</span>
          <span className="pd-kpi__label">{i.label}</span>
        </Link>
      ))}
    </div>
  );
}

export function Novedades() {
  return (
    <ol className="pd-news">
      {novedades.map((n) => (
        <li key={n.titulo} className="pd-news__item">
          <span className="pd-news__date">{n.fecha}</span>
          <Link to={n.to} className="pd-news__body">
            <span className="pd-news__title">{n.titulo}</span>
            <span className="pd-news__text">{n.texto}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
