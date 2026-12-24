import fs from 'node:fs/promises';
import path from 'node:path';
import yaml from 'js-yaml';
import { site, fetchFile, listDir, mode } from './lib/source.mjs';

const metaFile = path.join(site, 'src/data/tools-meta.json');
const outFile = path.join(site, 'src/data/tool-versions.json');
const meta = JSON.parse(await fs.readFile(metaFile, 'utf8'));

const parse = (v) => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+](.+))?$/.exec(String(v));
  return m ? { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || '' } : null;
};
const compare = (a, b) => {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return 0;
  return x.major - y.major || x.minor - y.minor || x.patch - y.patch;
};
const stable = (v) => {
  const p = parse(v);
  return p && !p.pre;
};
const diffType = (current, latest) => {
  const a = parse(current);
  const b = parse(latest);
  if (!a || !b || compare(current, latest) >= 0) return 'al-dia';
  if (b.major > a.major) return 'major';
  if (b.minor > a.minor) return 'minor';
  return 'patch';
};

const indexCache = new Map();
async function helmIndex(repo) {
  const url = `${repo.replace(/\/$/, '')}/index.yaml`;
  if (!indexCache.has(url)) {
    indexCache.set(
      url,
      (async () => {
        const res = await fetch(url, { headers: { 'User-Agent': 'platform-docs-versions' }, redirect: 'follow' });
        if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
        return yaml.load(await res.text(), { json: true });
      })(),
    );
  }
  return indexCache.get(url);
}

async function fromHelm(repo, chart, current) {
  const index = await helmIndex(repo);
  const entries = (index.entries?.[chart] || []).filter((e) => stable(e.version));
  if (!entries.length) throw new Error(`${chart}: sin versiones en ${repo}`);
  entries.sort((a, b) => compare(b.version, a.version));
  const latest = entries[0];
  const cur = (index.entries?.[chart] || []).find((e) => String(e.version) === String(current));
  const newer = entries.filter((e) => compare(e.version, current) > 0).length;
  return {
    latest: String(latest.version),
    latestApp: latest.appVersion ? String(latest.appVersion) : '',
    latestDate: latest.created ? String(latest.created).slice(0, 10) : '',
    currentApp: cur?.appVersion ? String(cur.appVersion) : '',
    currentDate: cur?.created ? String(cur.created).slice(0, 10) : '',
    newer,
  };
}

async function fromOci(repo, chart, current) {
  const name = `${repo.replace(/^oci:\/\/ghcr\.io\//, '')}/${chart}`;
  const tokenRes = await fetch(`https://ghcr.io/token?scope=repository:${name}:pull`);
  if (!tokenRes.ok) throw new Error(`${name}: token HTTP ${tokenRes.status}`);
  const { token } = await tokenRes.json();
  const res = await fetch(`https://ghcr.io/v2/${name}/tags/list?n=1000`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${name}: tags HTTP ${res.status}`);
  const tags = ((await res.json()).tags || []).filter(stable).sort((a, b) => compare(b, a));
  if (!tags.length) throw new Error(`${name}: sin tags`);
  return {
    latest: tags[0],
    latestApp: tags[0],
    latestDate: '',
    currentApp: String(current),
    currentDate: '',
    newer: tags.filter((t) => compare(t, current) > 0).length,
  };
}

const previous = await fs
  .readFile(outFile, 'utf8')
  .then(JSON.parse)
  .catch(() => ({ tools: [] }));

const tools = [];
const errors = [];
for (const dir of await listDir('platform-charts', 'tools')) {
  const raw = await fetchFile('platform-charts', `tools/${dir}/Chart.yaml`);
  if (!raw) continue;
  const chart = yaml.load(raw);
  const info = meta.tools[dir] || {};
  const seen = new Set();
  for (const dep of chart.dependencies || []) {
    const key = `${dep.name}@${dep.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const base = {
      tool: dir,
      chart: dep.name,
      repository: dep.repository,
      current: String(dep.version),
      workflow: info.workflow || '',
      component: info.component || dir,
      group: info.group || dir,
      notes: info.notes || '',
      releaseNotes: info.releaseNotes || '',
      upgradeGuide: info.upgradeGuide || '',
    };
    try {
      const upstream = dep.repository.startsWith('oci://') ? await fromOci(dep.repository, dep.name, dep.version) : await fromHelm(dep.repository, dep.name, dep.version);
      tools.push({ ...base, ...upstream, diff: diffType(dep.version, upstream.latest), verified: true });
    } catch (err) {
      errors.push(`${dir}/${dep.name}: ${err.message}`);
      const old = previous.tools.find((t) => t.tool === dir && t.chart === dep.name && t.current === String(dep.version));
      tools.push(old ? { ...old, ...base, verified: false } : { ...base, latest: '', latestApp: '', latestDate: '', currentApp: '', currentDate: '', newer: 0, diff: 'sin-datos', verified: false });
    }
  }
  if (!(chart.dependencies || []).length) {
    tools.push({
      tool: dir,
      chart: dir,
      repository: 'platform-charts',
      current: String(chart.version),
      latest: String(chart.version),
      latestApp: '',
      latestDate: '',
      currentApp: '',
      currentDate: '',
      newer: 0,
      diff: 'propio',
      verified: true,
      workflow: info.workflow || '',
      component: info.component || dir,
      group: info.group || dir,
      notes: info.notes || '',
      releaseNotes: '',
      upgradeGuide: '',
    });
  }
}

if (!tools.length) {
  console.log(`versions (${mode}): no se encontró platform-charts; se mantiene ${path.relative(site, outFile)}`);
  process.exit(0);
}

const order = Object.keys(meta.tools);
tools.sort((a, b) => order.indexOf(a.tool) - order.indexOf(b.tool) || a.chart.localeCompare(b.chart));
const generated = new Date().toISOString().slice(0, 10);
await fs.writeFile(outFile, `${JSON.stringify({ generated, source: mode, tools }, null, 2)}\n`);
console.log(`versions (${mode}): ${tools.length} charts, ${tools.filter((t) => ['major', 'minor', 'patch'].includes(t.diff)).length} con versión nueva`);
if (errors.length) console.log(`sin verificar: ${errors.join(' | ')}`);
