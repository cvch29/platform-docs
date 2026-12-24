import React, { useMemo, useState } from 'react';
import Link from '@docusaurus/Link';
import data from '@site/src/data/tool-versions.json';

const diffLabels = {
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
  'al-dia': 'Al día',
  propio: 'Chart propio',
  'sin-datos': 'Sin datos',
};

const filters = [
  { id: 'todas', label: 'Todas', test: () => true },
  { id: 'nuevas', label: 'Con versión nueva', test: (t) => ['major', 'minor', 'patch'].includes(t.diff) },
  { id: 'major', label: 'Major', test: (t) => t.diff === 'major' },
  { id: 'al-dia', label: 'Al día', test: (t) => t.diff === 'al-dia' || t.diff === 'propio' },
];

const pending = (t) => ['major', 'minor', 'patch'].includes(t.diff);

export function VersionSummary() {
  const counts = useMemo(() => {
    const c = { total: data.tools.length, major: 0, minor: 0, patch: 0, ok: 0 };
    for (const t of data.tools) {
      if (t.diff in c) c[t.diff] += 1;
      else c.ok += 1;
    }
    return c;
  }, []);
  const items = [
    { label: 'Charts', value: counts.total },
    { label: 'Major pendientes', value: counts.major, tone: counts.major ? 'major' : '' },
    { label: 'Minor pendientes', value: counts.minor, tone: counts.minor ? 'minor' : '' },
    { label: 'Patch pendientes', value: counts.patch, tone: counts.patch ? 'patch' : '' },
    { label: 'Al día', value: counts.ok, tone: 'ok' },
  ];
  return (
    <div className="pd-kpis">
      {items.map((i) => (
        <div key={i.label} className={`pd-kpi ${i.tone ? `pd-kpi--${i.tone}` : ''}`}>
          <span className="pd-kpi__value">{i.value}</span>
          <span className="pd-kpi__label">{i.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Generated() {
  return (
    <>
      {data.generated} ({data.source === 'github' ? 'desde GitHub' : 'copia local'})
    </>
  );
}

export default function ToolVersions() {
  const [filter, setFilter] = useState('todas');
  const [query, setQuery] = useState('');
  const active = filters.find((f) => f.id === filter);
  const q = query.trim().toLowerCase();
  const rows = data.tools.filter((t) => active.test(t) && (!q || `${t.tool} ${t.chart} ${t.group}`.toLowerCase().includes(q)));

  return (
    <div className="pd-versions">
      <div className="pd-toolbar">
        <div className="pd-segment" role="tablist" aria-label="Filtrar">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={filter === f.id ? 'is-active' : ''}
              onClick={() => setFilter(f.id)}>
              {f.label}
              <span className="pd-segment__count">{data.tools.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        <input className="pd-filter" type="search" placeholder="Filtrar por herramienta…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filtrar por herramienta" />
      </div>
      <div className="pd-table-wrap">
        <table className="pd-table">
          <thead>
            <tr>
              <th>Herramienta</th>
              <th>Chart upstream</th>
              <th>Actual</th>
              <th>Última publicada</th>
              <th>Diferencia</th>
              <th>Workflow</th>
              <th>Notas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={`${t.tool}-${t.chart}`} className={pending(t) ? 'is-pending' : ''}>
                <td>
                  <span className="pd-table__strong">{t.tool}</span>
                  <span className="pd-table__muted">{t.group}</span>
                </td>
                <td>
                  <code>{t.chart}</code>
                </td>
                <td>
                  <span className="pd-table__strong">{t.current}</span>
                  {t.currentApp && <span className="pd-table__muted">app {t.currentApp}</span>}
                </td>
                <td>
                  <span className="pd-table__strong">{t.latest || '—'}</span>
                  {t.latestApp && <span className="pd-table__muted">app {t.latestApp}</span>}
                  {t.latestDate && <span className="pd-table__muted">{t.latestDate}</span>}
                </td>
                <td>
                  <span className={`pd-pill pd-pill--${t.diff}`}>{diffLabels[t.diff] || t.diff}</span>
                  {pending(t) && t.newer > 1 && <span className="pd-table__muted">{t.newer} versiones detrás</span>}
                  {!t.verified && <span className="pd-table__muted">sin verificar</span>}
                </td>
                <td>{t.workflow ? <code>{t.workflow}</code> : '—'}</td>
                <td className="pd-table__notes">
                  {t.notes}
                  {(t.releaseNotes || t.upgradeGuide) && (
                    <span className="pd-table__links">
                      {t.releaseNotes && <Link to={t.releaseNotes}>Releases</Link>}
                      {t.upgradeGuide && <Link to={t.upgradeGuide}>Guía de upgrade</Link>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="pd-table__empty">
                  Ninguna herramienta coincide con el filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
