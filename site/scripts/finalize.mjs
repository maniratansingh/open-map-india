import fs from 'node:fs';
import path from 'node:path';

const siteDir = path.resolve(import.meta.dirname, '..');
const root = path.resolve(siteDir, '..');
const uiDir = path.join(root, 'ui');

const builtHtml = path.join(uiDir, 'index.html');
if (!fs.existsSync(builtHtml)) {
  console.error('ui/index.html missing — did vite build run?');
  process.exit(1);
}
// Built with base './' so it works from ui/, then served from the repo root:
// rewrite asset URLs from ./assets/… to ./ui/assets/….
let html = fs.readFileSync(builtHtml, 'utf8');
html = html.replace(/(["'])\.\/assets\//g, '$1./ui/assets/');
if (html.includes('./assets/') || html.includes('"/assets/')) {
  console.error('Unrewritten asset URL in ui/index.html');
  process.exit(1);
}
fs.writeFileSync(path.join(root, 'index.html'), html);
fs.unlinkSync(builtHtml);
console.log('Wrote root index.html (assets in ui/assets)');
