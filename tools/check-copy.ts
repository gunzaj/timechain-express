// Copy centralisation check (spec section 12B):
// user-visible wording lives in src/lib/copy.ts, not as hard-coded strings in
// component or screen templates. Scans every .svelte file outside <script> and
// <style> for literal text nodes and literal user-facing attributes.
// Run:  npx tsx tools/check-copy.ts
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SRC = join(ROOT, 'src');

const USER_ATTRS = new Set([
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'title',
  'alt',
  'placeholder',
  'label',
  'content',
]);

interface Finding {
  file: string;
  line: number;
  kind: string;
  text: string;
}

const findings: Finding[] = [];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.svelte')) out.push(full);
  }
  return out;
}

/** Blank out a range while keeping newlines so line numbers stay true. */
function blank(s: string): string {
  return s.replace(/[^\n]/g, ' ');
}

/** Remove Svelte {…} expressions, respecting nested braces and strings. */
function stripExpressions(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] === '{') {
      let depth = 0;
      let j = i;
      while (j < s.length) {
        const c = s[j];
        if (c === "'" || c === '"' || c === '`') {
          const q = c;
          j += 1;
          while (j < s.length && s[j] !== q) {
            if (s[j] === '\\') j += 1;
            j += 1;
          }
        } else if (c === '/' && s[j + 1] === '*') {
          j = s.indexOf('*/', j + 2);
          if (j < 0) break;
          j += 1;
        } else if (c === '{') {
          depth += 1;
        } else if (c === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }
      out += blank(s.slice(i, Math.min(j + 1, s.length)));
      i = j + 1;
    } else {
      out += s[i];
      i += 1;
    }
  }
  return out;
}

const LETTER = /[A-Za-z\u00C0-\u024F]/;

for (const file of walk(SRC)) {
  const raw = readFileSync(file, 'utf8');
  const rel = relative(ROOT, file);
  // Keep line numbers: blank script/style blocks in place.
  let markup = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, blank)
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);

  const lineOf = (offset: number) => raw.slice(0, offset).split('\n').length;

  // 1. Literal attributes on tags.
  for (const tag of markup.matchAll(/<[A-Za-z][^>]*?>/gs)) {
    const text = tag[0];
    for (const attr of text.matchAll(/([:@A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const name = attr[1].toLowerCase().replace(/^.*:/, '');
      if (!USER_ATTRS.has(name)) continue;
      const value = attr[2] ?? attr[3] ?? '';
      // Expressions like "Settings" are fine when they are just COPY lookups etc.;
      // pure literal wording is flagged.
      if (!LETTER.test(value)) continue;
      findings.push({
        file: rel,
        line: lineOf(tag.index! + attr.index!),
        kind: `attr ${attr[1]}`,
        text: value,
      });
    }
  }

  // 2. Literal text nodes between tags, after removing {…} expressions.
  const stripped = stripExpressions(markup);
  for (const chunk of stripped.matchAll(/>([^<>]+)</g)) {
    const value = chunk[1].replace(/\s+/g, ' ').trim();
    if (!value || !LETTER.test(value)) continue;
    findings.push({
      file: rel,
      line: lineOf(chunk.index!),
      kind: 'text',
      text: value,
    });
  }
}

if (findings.length > 0) {
  console.error(`Found ${findings.length} hard-coded UI string(s) outside src/lib/copy.ts:\n`);
  for (const f of findings) console.error(`  ${f.file}:${f.line} [${f.kind}] ${JSON.stringify(f.text)}`);
  console.error('\nMove user-visible wording into COPY in src/lib/copy.ts.');
  process.exit(1);
}
console.log('Copy check passed: no hard-coded UI wording in .svelte templates.');
