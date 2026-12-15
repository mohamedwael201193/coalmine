// Builds public/coalmine-offline.html: one self-contained file (inline script and style, allowed by hash) built from
// src/engine. Its Content-Security-Policy blocks every network request. Run by `npm run build` and `npm run build:offline`.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const r = await build({
  entryPoints: [resolve(root, 'src/offline/main.ts')],
  bundle: true, minify: true, format: 'iife', target: 'es2020', platform: 'browser', write: false, legalComments: 'none', logLevel: 'warning',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trim();
const css = readFileSync(resolve(root, 'src/offline/offline.css'), 'utf8').trim();
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const csp = `default-src 'none'; script-src ${hash(js)}; style-src ${hash(css)}; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`;
const page = readFileSync(resolve(root, 'src/offline/page.html'), 'utf8')
  .replace('__CSP__', () => csp).replace('__CSS__', () => css).replace('__JS__', () => js);
writeFileSync(resolve(root, 'public/coalmine-offline.html'), page);
console.log(`public/coalmine-offline.html ${(page.length / 1024).toFixed(0)} KB`);
console.log(`sha256 ${createHash('sha256').update(page).digest('hex')}`);
