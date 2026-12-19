// Shared test harness: builds dist if needed, serves it with `vite preview` on
// a free local port, and launches the installed Chrome for Playwright.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from 'playwright-core';

export const ROOT = resolve(import.meta.dirname, '..');

export function chromePath(): string | undefined {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ].filter((p): p is string => !!p);
  return candidates.find((p) => existsSync(p));
}

export async function launchBrowser(): Promise<Browser> {
  const executablePath = chromePath();
  return await chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-gpu', '--hide-scrollbars'],
  });
}

async function waitForServer(url: string, child: ChildProcess, timeoutMs = 20_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode != null) throw new Error(`preview server exited with code ${child.exitCode}`);
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`preview server did not start at ${url}`);
}

export interface Preview {
  url: string;
  stop: () => void;
}

export async function startPreview(): Promise<Preview> {
  if (!existsSync(resolve(ROOT, 'dist/index.html'))) {
    console.log('dist/ is missing; running npm run build first...');
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }
  const viteBin = resolve(ROOT, 'node_modules/vite/bin/vite.js');
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const port = 4500 + Math.floor(Math.random() * 450);
    const child = spawn(
      process.execPath,
      [viteBin, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
      { cwd: ROOT, stdio: 'ignore' },
    );
    const url = `http://127.0.0.1:${port}/`;
    try {
      await waitForServer(url, child);
      return {
        url,
        stop: () => {
          try {
            child.kill('SIGTERM');
          } catch {
            // already gone
          }
        },
      };
    } catch (err) {
      lastErr = err;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('could not start preview server');
}
