// Bundle budget check (spec section 12):
//   - initial JS + CSS under 400 KB before fonts
//   - self-hosted fonts under 250 KB
//   - nothing loaded from a third-party host by the page shell
//   - example-mode fixtures stay lazy (not referenced by index.html)
// Run after `npm run build`:  npx tsx tools/check-bundle.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = resolve(ROOT, 'dist');
const ASSETS = resolve(DIST, 'assets');

const INITIAL_KB = 400;
const FONTS_KB = 250;
const kb = (n: number) => Math.round((n / 1024) * 10) / 10;

let failures = 0;
function check(name: string, ok: boolean, detail: string): void {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name} — ${detail}`);
  if (!ok) failures += 1;
}

const htmlPath = resolve(DIST, 'index.html');
let html: string;
try {
  html = readFileSync(htmlPath, 'utf8');
} catch {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

const files = readdirSync(ASSETS);
const size = (name: string) => statSync(resolve(ASSETS, name)).size;

// Assets referenced directly by the page shell: <script src>, <link href>.
const ASSET_REF = /(?:src|href)="(?:\.\/|\/)assets\/([^"]+)"/g;
const referenced = [...html.matchAll(ASSET_REF)].map((m) => m[1]);
const initial = referenced.filter((f) => files.includes(f));

// Initial payload = scripts and stylesheets the page loads up front (modulepreloads
// included). Lazy chunks such as the example-mode fixtures are not referenced here.
const initialScriptsStyles = initial.filter((f) => /\.(js|css)$/.test(f));
const initialBytes = initialScriptsStyles.reduce((sum, f) => sum + size(f), 0);
check(
  `initial JS + CSS under ${INITIAL_KB} KB`,
  initialBytes <= INITIAL_KB * 1024,
  `${kb(initialBytes)} KB (${initialScriptsStyles.join(', ')})`,
);

const lazyFixtures = files.filter((f) => /^fixtures-.*\.js$/.test(f));
const lazyReferenced = lazyFixtures.some((f) => html.includes(f));
check(
  'example-mode fixtures are lazy-loaded',
  lazyFixtures.length > 0 && !lazyReferenced,
  lazyFixtures.map((f) => `${f} ${kb(size(f))} KB`).join(', ') || 'no fixtures chunk found',
);

const fontFiles = files.filter((f) => /\.(woff2?|ttf|otf)$/.test(f));
const fontBytes = fontFiles.reduce((sum, f) => sum + size(f), 0);
check(
  `self-hosted fonts under ${FONTS_KB} KB`,
  fontBytes > 0 && fontBytes <= FONTS_KB * 1024,
  `${kb(fontBytes)} KB (${fontFiles.length} files: ${fontFiles.join(', ')})`,
);

// Anything the browser fetches on first load must be same-origin.
const externalTags = [...html.matchAll(/<(?:script|link|img|iframe)\b[^>]*?(?:src|href)="(https?:\/\/[^"]+)"/g)].map(
  (m) => m[1],
);
check(
  'page shell loads no third-party scripts, styles or fonts',
  externalTags.length === 0,
  externalTags.length ? externalTags.join(', ') : 'all assets are local',
);

const manifest = referenced;
const missing = manifest.filter((f) => !files.includes(f));
check('every asset referenced by index.html exists in dist/assets', missing.length === 0, missing.length ? missing.join(', ') : `${manifest.length} references resolved`);

if (failures > 0) {
  console.error(`\n${failures} bundle check(s) failed.`);
  process.exit(1);
}
console.log('\nBundle budget checks passed.');
