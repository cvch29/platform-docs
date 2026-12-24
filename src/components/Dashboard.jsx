import React, { useEffect, useMemo, useState } from 'react';
import Link from '@docusaurus/Link';
import { useAllDocsData } from '@docusaurus/plugin-content-docs/client';
import { ArrowRight, Boxes, Compass, FlaskConical, FolderGit2, ShieldCheck, Sun, Wrench, Server, UserRound } from 'lucide-react';
import estado from '@site/src/data/estado.json';
import versions from '@site/src/data/tool-versions.json';
import valuesStats from '@site/src/data/values-stats.json';
import novedades from '@site/src/data/novedades.json';

const statusLabel = { ok: 'Listo', 'en-curso': 'En curso', pendiente: 'Pendiente' };
const tagTones = ['violet', 'pink', 'green', 'orange', 'blue', 'sky'];
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isoToEs = (d) => d.split("-").reverse().join("-");
const toneFor = (text) => tagTones[[...text].reduce((a, c) => a + c.charCodeAt(0), 0) % tagTones.length];

function Card({ title, action, className = '', children }) {
  return (
    <section className={`pd-dcard ${className}`}>
      {(title || action) && (
        <header className="pd-dcard__head">
          {title && <h2 className="pd-dcard__title">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Tag({ children, tone }) {
  return <span className={`pd-tag pd-tag--${tone || toneFor(String(children))}`}>{children}</span>;
}

export function Welcome() {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(new Date()), []);
  const weekday = now ? new Intl.DateTimeFormat('es', { weekday: 'long' }).format(now) : '';
  const month = now ? upper(new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' }).format(now)) : '';
  return (
    <div className="pd-welcome-row">
      <div className="pd-pillcard">
        <span className="pd-pillcard__icon" aria-hidden="true">
          <Sun size={20} strokeWidth={1.75} />
        </span>
        <span className="pd-pillcard__text">
          <span className="pd-pillcard__eyebrow">¡Bienvenido de nuevo!</span>
          <span className="pd-pillcard__title">Plataforma DevSecOps</span>
        </span>
      </div>
      <div className="pd-pillcard pd-pillcard--date" aria-live="polite">
        <span className="pd-pillcard__day">{now ? now.getDate() : '··'}</span>
        <span className="pd-pillcard__text">
          <span className="pd-pillcard__title pd-capitalize">{weekday || ' '}</span>
          <span className="pd-pillcard__eyebrow">{month || ' '}</span>
        </span>
      </div>
    </div>
  );
}

export function ToolsCard() {
  const behind = versions.tools.filter((t) => t.newer > 0).sort((a, b) => b.newer - a.newer);
  const max = Math.max(1, ...behind.map((t) => t.newer));
  const pending = behind.length;
  return (
    <Card
      title="Herramientas"
      action={
        <Link className="pd-chip" to="/herramientas/versiones">
          Ver versiones
        </Link>
      }>
      <div className="pd-metric">
        <div>
          <span className="pd-metric__value">{versions.tools.length}</span>
          <span className="pd-metric__label">Charts en platform-charts</span>
        </div>
        <span className="pd-metric__divider" aria-hidden="true" />
        <p className="pd-metric__note">
          {pending} con versión nueva.
          <br />
          Comparado el {isoToEs(versions.generated)}.
        </p>
      </div>
      <p className="pd-dcard__sub">Versiones publicadas por delante de la actual</p>
      <ul className="pd-bars" aria-label="Versiones por delante, por chart">
        {behind.map((t) => (
          <li key={`${t.tool}-${t.chart}`} className="pd-bars__row" title={`${t.tool}: ${t.current} → ${t.latest} (${t.newer} versiones)`}>
            <span className="pd-bars__label">{t.tool}</span>
            <span className="pd-bars__track">
              <span className="pd-bars__fill" style={{ width: `${(t.newer / max) * 100}%` }} />
            </span>
            <span className="pd-bars__value">{t.newer}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Ring({ value, label, tone }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const pct = Math.round(value * 100);
  return (
    <figure className={`pd-ring pd-ring--${tone}`}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${pct} %`}>
        <circle className="pd-ring__track" cx="50" cy="50" r={r} />
        <circle className="pd-ring__fill" cx="50" cy="50" r={r} strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 50 50)" />
        <text x="50" y="50" className="pd-ring__text" dominantBaseline="central" textAnchor="middle">
          {pct}%
        </text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function ProgressCard() {
  const upToDate = versions.tools.filter((t) => ['al-dia', 'propio'].includes(t.diff)).length;
  const rings = [
    { label: 'Herramientas al día', value: upToDate / versions.tools.length, tone: 'teal', to: '/herramientas/versiones' },
    ...estado.progreso.map((p, i) => ({ label: p.titulo, value: p.hechos / p.total, tone: i === 0 ? 'violet' : 'orange', to: p.doc })),
  ];
  const count = (s) => estado.frentes.filter((f) => f.estado === s).length;
  const overall = Math.round((rings.reduce((a, r) => a + r.value, 0) / rings.length) * 100);
  return (
    <Card title="Progreso" action={<Link className="pd-chip" to="/estado">Estado</Link>}>
      <div className="pd-metric">
        <div>
          <span className="pd-metric__value">{overall}%</span>
          <span className="pd-metric__label">Promedio de avance</span>
        </div>
        <span className="pd-metric__divider" aria-hidden="true" />
        <p className="pd-metric__note">
          Herramientas, hub y laboratorio.
          <br />
          Datos de {estado.fecha}.
        </p>
      </div>
      <div className="pd-rings">
        {rings.map((r) => (
          <Link key={r.label} to={r.to} className="pd-rings__item">
            <Ring {...r} />
          </Link>
        ))}
      </div>
      <div className="pd-counts">
        <Link to="/estado" className="pd-counts__item pd-counts__item--teal">
          <span className="pd-counts__value">{count('en-curso')}</span>
          <span className="pd-counts__label">En curso</span>
        </Link>
        <Link to="/estado" className="pd-counts__item pd-counts__item--violet">
          <span className="pd-counts__value">{count('ok')}</span>
          <span className="pd-counts__label">Listos</span>
        </Link>
        <Link to="/estado" className="pd-counts__item pd-counts__item--orange">
          <span className="pd-counts__value">{count('pendiente')}</span>
          <span className="pd-counts__label">Pendientes</span>
        </Link>
      </div>
    </Card>
  );
}

export function FeaturedCard() {
  const coverage = Math.round((valuesStats.described / Math.max(1, valuesStats.keys)) * 100);
  return (
    <Card title="Destacado" action={<Tag tone="orange">Nuevo</Tag>}>
      <h3 className="pd-featured__title">Values de aplicaciones</h3>
      <div className="pd-tags">
        <Tag tone="blue">Helm</Tag>
        <Tag tone="green">Argo Rollouts</Tag>
        <Tag tone="orange">Kyverno</Tag>
      </div>
      <p className="pd-featured__text">
        Todo lo que acepta el chart <code>{valuesStats.chart}</code> {valuesStats.version}: servicio, recursos, probes, config, secretos de Key Vault, exposición con Istio o NGINX y estrategia de despliegue.
      </p>
      <div className="pd-featured__stats">
        <div className="pd-mini">
          <span className="pd-mini__label">Claves documentadas</span>
          <span className="pd-mini__value">{valuesStats.keys}</span>
        </div>
        <div className="pd-mini">
          <span className="pd-mini__label">Cobertura</span>
          <span className="pd-progress" role="progressbar" aria-valuenow={coverage} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${coverage}%` }}>{coverage}%</span>
          </span>
        </div>
      </div>
      <Link className="pd-outline-btn" to="/apps">
        Empezar a leer
        <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
      </Link>
    </Card>
  );
}

const sectionMeta = [
  { prefix: 'apps/', title: 'Aplicaciones · values', Icon: Boxes, tone: 'pink', to: '/apps' },
  { prefix: 'herramientas/', title: 'Herramientas', Icon: Wrench, tone: 'orange', to: '/herramientas' },
  { prefix: 'seguridad/', title: 'Seguridad y accesos', Icon: ShieldCheck, tone: 'blue', to: '/seguridad' },
  { prefix: 'laboratorios/', title: 'Laboratorios', Icon: FlaskConical, tone: 'green', to: '/laboratorios' },
  { prefix: 'empezar/', title: 'Empezar', Icon: Compass, tone: 'violet', to: '/empezar' },
  { prefix: 'repos/', title: 'Repositorios', Icon: FolderGit2, tone: 'sky', to: '/repos' },
];

export function SectionsCard() {
  const all = useAllDocsData();
  const docs = useMemo(() => Object.values(all).flatMap((p) => p.versions.flatMap((v) => v.docs)), [all]);
  return (
    <Card title="Por sección">
      <ul className="pd-list">
        {sectionMeta.map(({ prefix, title, Icon, tone, to }) => {
          const n = docs.filter((d) => d.id.startsWith(prefix)).length;
          return (
            <li key={prefix}>
              <Link to={to} className="pd-list__row">
                <span className={`pd-list__icon pd-tone--${tone}`} aria-hidden="true">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="pd-list__text">
                  <span className="pd-list__title">{title}</span>
                  <span className="pd-list__sub">{n} páginas</span>
                </span>
                <ArrowRight className="pd-list__arrow" size={16} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const filters = [
  { id: 'todos', label: 'Todos' },
  { id: 'en-curso', label: 'En curso' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'ok', label: 'Listos' },
];

export function WorkCard() {
  const [filter, setFilter] = useState('todos');
  const items = estado.frentes.filter((f) => filter === 'todos' || f.estado === filter);
  return (
    <Card
      title="Frentes de trabajo"
      className="pd-dcard--wide"
      action={
        <div className="pd-segment" role="tablist" aria-label="Filtrar frentes">
          {filters.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'is-active' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      }>
      <div className="pd-work">
        {items.map((f) => (
          <Link key={f.titulo} to={f.doc} className="pd-work__item">
            <span className="pd-work__title">{f.titulo}</span>
            <span className="pd-work__text">{f.avance}</span>
            <span className="pd-tags">
              {f.area.map((a) => (
                <Tag key={a}>{a}</Tag>
              ))}
            </span>
            <span className="pd-work__foot">
              <span className="pd-work__avatar" aria-hidden="true">
                <UserRound size={16} strokeWidth={1.75} />
              </span>
              <span className="pd-work__who">
                <span>{f.responsable}</span>
                <span className={`pd-status pd-status--${f.estado}`}>
                  <span className="pd-status__dot" aria-hidden="true" />
                  {statusLabel[f.estado]}
                </span>
              </span>
            </span>
          </Link>
        ))}
        {!items.length && <p className="pd-work__empty">Nada en este estado.</p>}
      </div>
    </Card>
  );
}

export function ClustersCard() {
  return (
    <Card title="Clústeres AKS" action={<Link className="pd-chip" to="/estado">Detalle</Link>} className="pd-dcard--wide">
      <div className="pd-cl">
        {estado.clusters.map((c) => (
          <Link key={c.nombre} to={c.doc} className="pd-cl__item">
            <span className="pd-cl__icon" aria-hidden="true">
              <Server size={18} strokeWidth={1.75} />
            </span>
            <span className="pd-cl__text">
              <code className="pd-cl__name">{c.nombre}</code>
              <span className="pd-cl__meta">
                {c.gestor} · auto-sync {c.autoSync.startsWith('No') ? 'no' : 'sí'} · {c.herramientas.length} herramientas
              </span>
            </span>
            <span className={`pd-status pd-status--${c.estado}`}>
              <span className="pd-status__dot" aria-hidden="true" />
              {statusLabel[c.estado]}
            </span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

export function NewsCard() {
  return (
    <Card title="Novedades">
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
    </Card>
  );
}

export default function Dashboard() {
  return (
    <div className="pd-dash">
      <Welcome />
      <div className="pd-grid pd-grid--3">
        <ToolsCard />
        <ProgressCard />
        <FeaturedCard />
      </div>
      <div className="pd-grid pd-grid--side">
        <SectionsCard />
        <WorkCard />
      </div>
      <div className="pd-grid pd-grid--side">
        <NewsCard />
        <ClustersCard />
      </div>
    </div>
  );
}
