import fs from 'node:fs/promises';
import path from 'node:path';
import yaml from 'js-yaml';
import { site, fetchFile, owner, config, mode } from './lib/source.mjs';

const chartDir = 'charts/microservice-base';
const outFile = path.join(site, 'docs/apps/referencia.md');
const docs = JSON.parse(await fs.readFile(path.join(site, 'src/data/values-docs.json'), 'utf8'));

const [schemaRaw, valuesRaw, chartRaw] = await Promise.all([
  fetchFile('platform-charts', `${chartDir}/values.schema.json`),
  fetchFile('platform-charts', `${chartDir}/values.yaml`),
  fetchFile('platform-charts', `${chartDir}/Chart.yaml`),
]);

if (!schemaRaw || !valuesRaw || !chartRaw) {
  try {
    await fs.access(outFile);
    console.log(`values (${mode}): no se encontró el chart; se mantiene docs/apps/referencia.md`);
    process.exit(0);
  } catch {
    throw new Error(`values (${mode}): no se encontró ${chartDir} en platform-charts`);
  }
}

const schema = JSON.parse(schemaRaw);
const defaults = yaml.load(valuesRaw) || {};
const chart = yaml.load(chartRaw);

const resolve = (node) => (node && node.$ref ? schema.definitions[node.$ref.replace('#/definitions/', '')] : node) || {};
const get = (obj, parts) => parts.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const code = (s) => `\`${cell(s)}\``;

const typeOf = (node) => {
  if (node.type === 'array') {
    const item = resolve(node.items);
    return item.type === 'object' ? 'lista de objetos' : `lista de ${item.type || 'valores'}`;
  }
  if (Array.isArray(node.type)) return node.type.join(' o ');
  if (node.type === 'object' && node.additionalProperties && typeof node.additionalProperties === 'object') return 'mapa';
  return node.type || '—';
};

const rules = (node) => {
  const out = [];
  if (node.enum) out.push(node.enum.map(code).join(' · '));
  if (node.minimum !== undefined || node.maximum !== undefined) out.push(`${node.minimum ?? '…'} a ${node.maximum ?? '…'}`);
  if (node.minItems) out.push(`mín. ${node.minItems} elemento${node.minItems > 1 ? 's' : ''}`);
  if (node.maxLength) out.push(`máx. ${node.maxLength} caracteres`);
  if (node.pattern) out.push(`patrón ${code(node.pattern)}`);
  if (node.propertyNames?.pattern) out.push(`nombres ${code(node.propertyNames.pattern)}`);
  if (node.propertyNames?.not?.pattern) out.push(`sin ${code(node.propertyNames.not.pattern)}`);
  return out.join('<br/>') || '—';
};

const fmtDefault = (v) => {
  if (v === undefined) return '—';
  if (v === '') return code('""');
  if (Array.isArray(v) && !v.length) return code('[]');
  if (v && typeof v === 'object' && !Object.keys(v).length) return code('{}');
  if (v && typeof v === 'object') return code(JSON.stringify(v));
  return code(v);
};

const ownerLabel = { servicio: 'Servicio', pipeline: 'Pipeline', plataforma: 'DevSecOps' };
const missing = [];
const rows = {};

function add(section, key, node, required, def) {
  const desc = node.description && !docs.descriptions[key] ? node.description : docs.descriptions[key];
  if (!desc) missing.push(key);
  const owner = docs.owners[key] || docs.sections[section]?.owner || 'servicio';
  (rows[section] ||= []).push(
    `| ${code(key)}${required ? '<br/>**obligatoria**' : ''} | ${typeOf(node)} | ${fmtDefault(def)} | ${rules(node)} | ${ownerLabel[owner]} | ${cell(desc || '—')} |`,
  );
}

function walk(section, prefix, node, required, defParts) {
  node = resolve(node);
  const key = prefix;
  const isMap = node.type === 'object' && node.additionalProperties && typeof node.additionalProperties === 'object';
  if (node.type === 'object' && node.properties && !isMap) {
    if (prefix.includes('.') || prefix.endsWith('[]')) add(section, key, node, required, undefined);
    for (const [k, child] of Object.entries(node.properties)) {
      walk(section, `${prefix}.${k}`, child, (node.required || []).includes(k), defParts ? [...defParts, k] : null);
    }
    return;
  }
  if (node.type === 'array' && resolve(node.items).type === 'object' && resolve(node.items).properties) {
    add(section, key, node, required, defParts ? get(defaults, defParts) : undefined);
    const item = resolve(node.items);
    for (const [k, child] of Object.entries(item.properties)) {
      walk(section, `${prefix}[].${k}`, child, (item.required || []).includes(k), null);
    }
    return;
  }
  add(section, key, node, required, defParts ? get(defaults, defParts) : undefined);
}

function walkDefaults(section, prefix, value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) walkDefaults(section, `${prefix}.${k}`, v);
    return;
  }
  const type = Array.isArray(value) ? 'lista' : typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'number') : typeof value;
  add(section, prefix, { type }, false, value);
}

for (const [k, node] of Object.entries(schema.properties)) {
  const required = (schema.required || []).includes(k);
  const resolved = resolve(node);
  if (k === 'platform' && !resolved.properties) walkDefaults(k, k, defaults.platform || {});
  else if (resolved.type === 'object' && resolved.properties) {
    walk(k, k, resolved, required, [k]);
  } else walk(k, k, resolved, required, [k]);
}

const order = Object.keys(docs.sections);
const sections = Object.keys(rows).sort((a, b) => order.indexOf(a) - order.indexOf(b));
const header = '| Clave | Tipo | Por defecto | Reglas | Quién | Descripción |\n|---|---|---|---|---|---|';
const src = `https://github.com/${owner}/platform-charts/blob/${config.ref}/${chartDir}`;

const body = [
  '---',
  'title: "Referencia completa de values"',
  'sidebar_label: "Referencia completa"',
  'sidebar_position: 2',
  `description: "Todas las claves de microservice-base ${chart.version}: tipo, valor por defecto, reglas de validación y quién las define."`,
  `custom_edit_url: ${JSON.stringify(`${src}/values.schema.json`)}`,
  '---',
  '',
  `Generada en cada publicación desde [\`values.schema.json\`](${src}/values.schema.json) y [\`values.yaml\`](${src}/values.yaml) de \`microservice-base\` **${chart.version}** (Kubernetes \`${chart.kubeVersion}\`). Si el schema cambia, esta página cambia sola.`,
  '',
  ':::tip Cómo leer la tabla',
  '',
  '- **obligatoria**: el schema rechaza el despliegue si falta. Dentro de un bloque opcional, solo aplica cuando el bloque existe.',
  '- **Reglas**: lo que valida `helm` contra el schema antes de renderizar. Hay validaciones extra en las plantillas y en Kyverno: ver [Errores y validaciones](./errores.md).',
  '- **Quién**: *Servicio* en `helm/values.yaml` y `helm/values-<env>.yaml` del repo; *Pipeline* lo escribe en el GitOps del ambiente; *DevSecOps* en `platform-gitops-aks/envs/<env>/<servicio>/values.yaml`.',
  '',
  ':::',
  '',
  ...sections.flatMap((s) => [
    `## ${docs.sections[s]?.title || s}`,
    '',
    docs.sections[s]?.page ? `Guía: [${docs.sections[s].guide || docs.sections[s].title}](${docs.sections[s].page}).` : '',
    '',
    header,
    ...rows[s],
    '',
  ]),
].join('\n');

await fs.mkdir(path.dirname(outFile), { recursive: true });
await fs.writeFile(outFile, body.replace(/\n{3,}/g, '\n\n'));
const statsFile = path.join(site, 'src/data/values-stats.json');
const total = Object.values(rows).flat().length;
await fs.writeFile(statsFile, `${JSON.stringify({ chart: chart.name, version: chart.version, keys: total, described: total - missing.length, sections: sections.length }, null, 2)}\n`);
console.log(`values (${mode}): microservice-base ${chart.version}, ${Object.values(rows).flat().length} claves`);
if (missing.length) console.log(`sin descripción: ${missing.join(', ')}`);
