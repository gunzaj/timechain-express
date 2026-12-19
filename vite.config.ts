import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

function offlineShell(): Plugin {
  return {
    name: 'timechain-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const template = readFileSync(resolve('src/sw.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      const files = [
        'manifest.webmanifest', 'truck.svg', 'truck-180.png', 'truck-192.png',
        'truck-512.png', 'truck-maskable.png',
      ];
      for (const file of files) hash.update(file).update(readFileSync(resolve('public', file)));
      // Include lazy screens, fixtures and fonts as well as the entry point.
      for (const file of Object.keys(bundle).sort()) {
        if (file !== 'index.html' && !/^assets\/.*\.(js|css|woff2?|svg|png|webp|json)$/.test(file)) continue;
        const item = bundle[file];
        hash.update(file).update(item.type === 'chunk' ? item.code : item.source);
        files.push(file);
      }
      if (!files.includes('index.html')) this.error('Missing app shell');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__VERSION__', hash.digest('hex').slice(0, 20))
          .replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), offlineShell()],
  base: './',
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
