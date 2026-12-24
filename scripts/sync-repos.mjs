import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const config = JSON.parse(await fs.readFile(path.join(site, 'repos.json'), 'utf8'));
const owner = process.env.DOCS_OWNER || config.owner;
const token = process.env.DOCS_TOKEN || '';
const localRoot = path.resolve(site, process.env.DOCS_LOCAL_ROOT || '..');
const outDir = path.join(site, 'docs', 'repos');
const mode = token ? 'github' : 'local';

const moved = config.moved;

async function fetchFile(repo, file) {
  if (mode === 'local') {
    try {
      return await fs.readFile(path.join(localRoot, repo, file), 'utf8');
    } catch {
      return null;
    }
  }
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(config.ref)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github.raw+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'platform-docs-sync',
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${repo}/${file}: HTTP ${res.status}`);
  return await res.text();
}

async function listDir(repo, dir) {
  if (mode === 'local') {
    try {
      const entries = await fs.readdir(path.join(localRoot, repo, dir), { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
    } catch {
      return [];
    }
  }
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${dir}?ref=${encodeURIComponent(config.ref)}`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'platform-docs-sync' },
  });
  if (!res.ok) return [];
  return (await res.json()).filter((e) => e.type === 'dir').map((e) => e.name).sort();
}

function toDoc(dest, docFile, anchor) {
  let r = path.posix.relative(path.posix.dirname(`repos/${dest}`), docFile);
  if (!r.startsWith('.')) r = `./${r}`;
  return `${r}${anchor ? `#${anchor}` : ''}`;
}

function rewriteLinks(text, repo, file, dest, docsByPath) {
  const fromDir = path.posix.dirname(file);
  return text.replace(/(\]\()([^)\s]+)(\))/g, (m, open, target, close) => {
    if (/^(https?:|mailto:|#)/.test(target)) {
      for (const [src, route] of Object.entries(moved)) {
        const url = `https://github.com/${owner}/${src.replace('/', '/blob/main/')}`;
        if (target.split('#')[0] === url) return `${open}${toDoc(dest, route)}${close}`;
      }
      return m;
    }
    const [rel, anchor] = target.split('#');
    const resolved = path.posix.normalize(path.posix.join(fromDir, rel));
    const key = `${repo}/${resolved}`;
    if (moved[key]) return `${open}${toDoc(dest, moved[key])}${close}`;
    if (docsByPath[key]) return `${open}${toDoc(dest, `repos/${docsByPath[key]}`, anchor)}${close}`;
    const kind = /\.[a-z0-9]+$/i.test(resolved) ? 'blob' : 'tree';
    return `${open}https://github.com/${owner}/${repo}/${kind}/${config.ref}/${resolved}${anchor ? `#${anchor}` : ''}${close}`;
  });
}

function escapeOutsideCode(text) {
  const lines = text.split('\n');
  let fence = false;
  return lines
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      return line
        .split(/(`+[^`]*`+)/)
        .map((part, i) => (i % 2 ? part : part.replace(/<(?!\/?(br|details|summary|sub|sup|kbd|img|a|p|b|i|em|strong|code|pre|table|thead|tbody|tr|th|td)\b)/gi, '&lt;')))
        .join('');
    })
    .join('\n');
}

function frontMatter(title, label, position, editUrl) {
  return ['---', `title: ${JSON.stringify(title)}`, `sidebar_label: ${JSON.stringify(label)}`, `sidebar_position: ${position}`, `custom_edit_url: ${JSON.stringify(editUrl)}`, '---', ''].join('\n');
}

const plan = [];
for (const [index, repo] of config.repos.entries()) {
  const docs = [{ file: 'README.md', label: repo.label || repo.name, title: repo.title || repo.name }];
  for (const extra of repo.docs || []) docs.push(extra);
  for (const glob of repo.dirs || []) {
    for (const name of await listDir(repo.name, glob.dir)) {
      docs.push({ file: `${glob.dir}/${name}/${glob.file}`, slug: name, label: name, title: `${glob.title} ${name}`, group: glob.group });
    }
  }
  const single = docs.length === 1;
  docs.forEach((d, i) => {
    const slug = d.file === 'README.md' ? 'index' : d.slug || d.file.replace(/\/README\.md$/i, '').replace(/\.md$/i, '').replace(/[\/]/g, '-').toLowerCase();
    const dest = single ? `${repo.name}.md` : `${repo.name}/${d.group ? `${d.group}/` : ''}${slug}.md`;
    plan.push({ repo: repo.name, position: index + 1, inner: i + 1, single, dest, ...d });
  });
}

const docsByPath = Object.fromEntries(plan.map((p) => [`${p.repo}/${p.file}`, p.dest]));

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, '_category_.json'), JSON.stringify({ label: 'Repositorios', position: config.position, className: 'icon-repos', collapsed: true, link: { type: 'generated-index', slug: '/repos', title: 'Repositorios', description: 'README y documentos de cada repositorio de plataforma, sincronizados desde GitHub en cada publicación.' } }, null, 2));

let written = 0;
const missing = [];
const groups = new Set();
for (const p of plan) {
  const raw = await fetchFile(p.repo, p.file);
  if (raw === null) {
    missing.push(`${p.repo}/${p.file}`);
    continue;
  }
  let body = raw.replace(/^\uFEFF/, '');
  body = body.replace(/^---\n[\s\S]*?\n---\n/, '');
  body = body.replace(/^#\s+.*\n+/, '');
  body = rewriteLinks(body, p.repo, p.file, p.dest, docsByPath);
  body = escapeOutsideCode(body).replace(/<a name="([^"]+)"><\/a>/g, '<a id="$1"></a>');
  const editUrl = `https://github.com/${owner}/${p.repo}/blob/${config.ref}/${p.file}`;
  const position = p.single ? p.position : p.inner;
  const dest = path.join(outDir, p.dest);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  if (!p.single && !groups.has(p.repo)) {
    groups.add(p.repo);
    await fs.writeFile(path.join(outDir, p.repo, '_category_.json'), JSON.stringify({ label: p.repo, position: p.position, collapsed: true }, null, 2));
  }
  if (p.group && !groups.has(`${p.repo}/${p.group}`)) {
    groups.add(`${p.repo}/${p.group}`);
    await fs.writeFile(path.join(outDir, p.repo, p.group, '_category_.json'), JSON.stringify({ label: p.group, position: 90, collapsed: true }, null, 2));
  }
  const label = p.single ? p.repo : p.file === 'README.md' ? 'README' : p.label;
  await fs.writeFile(dest, `${frontMatter(p.title, label, position, editUrl)}\n${body.trim()}\n`);
  written += 1;
}

console.log(`sync (${mode}): ${written} documentos en docs/repos`);
if (missing.length) console.log(`no encontrados: ${missing.join(', ')}`);
