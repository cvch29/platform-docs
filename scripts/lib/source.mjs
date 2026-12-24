import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const config = JSON.parse(await fs.readFile(path.join(site, 'repos.json'), 'utf8'));
export const owner = process.env.DOCS_OWNER || config.owner;
const token = process.env.DOCS_TOKEN || '';
const localRoot = path.resolve(site, process.env.DOCS_LOCAL_ROOT || '..');
export const mode = token ? 'github' : 'local';

const headers = (accept) => ({
  Accept: accept,
  Authorization: `Bearer ${token}`,
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'platform-docs-sync',
});
const contentsUrl = (repo, file) =>
  `https://api.github.com/repos/${owner}/${repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(config.ref)}`;

export async function fetchFile(repo, file) {
  if (mode === 'local') {
    try {
      return await fs.readFile(path.join(localRoot, repo, file), 'utf8');
    } catch {
      return null;
    }
  }
  const res = await fetch(contentsUrl(repo, file), { headers: headers('application/vnd.github.raw+json') });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${repo}/${file}: HTTP ${res.status}`);
  return await res.text();
}

export async function listDir(repo, dir) {
  if (mode === 'local') {
    try {
      const entries = await fs.readdir(path.join(localRoot, repo, dir), { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
    } catch {
      return [];
    }
  }
  const res = await fetch(contentsUrl(repo, dir), { headers: headers('application/vnd.github+json') });
  if (!res.ok) return [];
  return (await res.json()).filter((e) => e.type === 'dir').map((e) => e.name).sort();
}
