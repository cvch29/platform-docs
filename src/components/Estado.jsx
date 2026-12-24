import React from 'react';
import Link from '@docusaurus/Link';
import data from '@site/src/data/estado.json';

const labels = { ok: 'Listo', 'en-curso': 'En curso', pendiente: 'Pendiente' };

export function Status({ value }) {
  return (
    <span className={`pd-status pd-status--${value}`}>
      <span className="pd-status__dot" aria-hidden="true" />
      {labels[value] || value}
    </span>
  );
}

export function Fecha() {
  return <>{data.fecha}</>;
}

export function Clusters() {
  return (
    <div className="pd-clusters">
      {data.clusters.map((c) => (
        <div key={c.nombre} className="pd-cluster">
          <div className="pd-cluster__head">
            <code className="pd-cluster__name">{c.nombre}</code>
            <Status value={c.estado} />
          </div>
          <dl className="pd-cluster__facts">
            <div>
              <dt>Ambiente</dt>
              <dd>{c.ambiente}</dd>
            </div>
            <div>
              <dt>Gestor de herramientas</dt>
              <dd>{c.gestor}</dd>
            </div>
            <div>
              <dt>Auto-sync</dt>
              <dd>{c.autoSync}</dd>
            </div>
            <div>
              <dt>Revisión</dt>
              <dd>
                <code>{c.revision}</code>
              </dd>
            </div>
          </dl>
          <p className="pd-cluster__note">{c.nota}</p>
          <details className="pd-cluster__tools">
            <summary>{c.herramientas.length} herramientas habilitadas</summary>
            <ul>
              {c.herramientas.map((t) => (
                <li key={t}>
                  <code>{t}</code>
                </li>
              ))}
            </ul>
          </details>
          <Link className="pd-cluster__link" to={c.doc}>
            Ver detalle
          </Link>
        </div>
      ))}
    </div>
  );
}

export function Frentes() {
  return (
    <div className="pd-rows">
      {data.frentes.map((f) => (
        <Link key={f.titulo} to={f.doc} className="pd-row">
          <span className="pd-row__title">{f.titulo}</span>
          <span className="pd-row__text">{f.avance}</span>
          <Status value={f.estado} />
        </Link>
      ))}
    </div>
  );
}

export function ClusterStrip() {
  return (
    <div className="pd-strip">
      {data.clusters.map((c) => (
        <Link key={c.nombre} to="/estado" className="pd-strip__item">
          <span className="pd-strip__env">{c.ambiente}</span>
          <code className="pd-strip__name">{c.nombre}</code>
          <Status value={c.estado} />
        </Link>
      ))}
    </div>
  );
}
