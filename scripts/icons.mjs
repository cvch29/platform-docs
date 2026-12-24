import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(site, 'node_modules/lucide-static/icons');
const icons = {
  home: 'house',
  dashboard: 'layout-dashboard',
  start: 'rocket',
  tools: 'wrench',
  security: 'shield-check',
  lab: 'flask-conical',
  repos: 'folder-git-2',
  apps: 'boxes',
};

const read = (name) =>
  fs
    .readFileSync(path.join(dir, `${name}.svg`), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s*class="[^"]*"/, '')
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .trim();
const uri = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;

const css = Object.entries(icons)
  .map(([key, name]) => `.icon-${key} {\n  --pd-icon: ${uri(read(name))};\n}`)
  .join('\n\n');
const chevron = read('chevron-up').replace(/currentColor/g, '#a1a1aa');
fs.writeFileSync(path.join(site, 'src/css/icons.css'), `${css}\n\n:root {\n  --ifm-menu-link-sublist-icon: ${uri(chevron)};\n}\n`);

const layers = read('layers').replace(/<svg[^>]*>/, '').replace('</svg>', '');
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9b7bff"/><stop offset="1" stop-color="#6a3dff"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#g)"/><g transform="translate(6 6) scale(0.8333)" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${layers}</g></svg>\n`;
fs.writeFileSync(path.join(site, 'static/img/logo.svg'), logo);
fs.writeFileSync(path.join(site, 'static/img/favicon.svg'), logo);
console.log(`icons: ${Object.keys(icons).length}`);
