import { readable } from 'svelte/store';

export type Route =
  | { name: 'depot' }
  | { name: 'convoy' }
  | { name: 'truck'; height: number | null; raw: string }
  | { name: 'tx'; txid: string; recipient?: boolean }
  | { name: 'address'; address: string }
  | { name: 'wallet'; key: string }
  | { name: 'find'; query: FindQuery }
  | { name: 'types' }
  | { name: 'story' }
  | { name: 'about' }
  | { name: 'notfound'; raw: string };

export interface FindQuery {
  ts?: number;
  tz?: string;
  name?: string;
}

export function parseHash(hash: string): Route {
  const raw = (hash || '').replace(/^#/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.replace(/^\/+/, '').replace(/\/+$/, '');
  const segs = path.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);

  if (segs.length === 0) return { name: 'depot' };
  switch (segs[0]) {
    case 'convoy':
      return { name: 'convoy' };
    case 'truck':
    case 'tx':
    case 'address':
    case 'wallet': {
      let id: string;
      try {
        id = decodeURIComponent(segs[1] ?? '');
      } catch {
        return { name: 'notfound', raw };
      }
      if (segs[0] === 'tx') {
        const recipient = params.get('view') === 'recipient';
        return recipient
          ? { name: 'tx', txid: id.toLowerCase(), recipient: true }
          : { name: 'tx', txid: id.toLowerCase() };
      }
      if (segs[0] === 'address') return { name: 'address', address: id };
      if (segs[0] === 'wallet') return { name: 'wallet', key: id };
      const height = /^\d+$/.test(id) ? Number(id) : null;
      return { name: 'truck', height, raw: id };
    }
    case 'find': {
      const q: FindQuery = {};
      const tsRaw = params.get('ts');
      if (tsRaw != null && tsRaw !== '') {
        const ts = Number(tsRaw);
        if (Number.isFinite(ts)) q.ts = Math.floor(ts);
      }
      const tz = params.get('tz');
      if (tz) q.tz = tz;
      const name = params.get('name');
      if (name) q.name = name.slice(0, 40);
      return { name: 'find', query: q };
    }
    case 'types':
      return { name: 'types' };
    case 'story':
      return { name: 'story' };
    case 'about':
      return { name: 'about' };
    default:
      return { name: 'notfound', raw };
  }
}

export const route = readable<Route>(parseHash(typeof location !== 'undefined' ? location.hash : ''), (set) => {
  if (typeof window === 'undefined') return;
  const onChange = () => set(parseHash(location.hash));
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
});

export function navigate(path: string): void {
  if (typeof location === 'undefined') return;
  const next = path.startsWith('#') ? path : `#${path}`;
  if (location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = next;
  }
}

export function defaultTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildFindHash(q: { ts?: number; tz?: string; name?: string }): string {
  const params = new URLSearchParams();
  if (q.ts != null) params.set('ts', String(q.ts));
  if (q.tz) params.set('tz', q.tz);
  if (q.name) params.set('name', q.name.slice(0, 40));
  const s = params.toString();
  return `#/find${s ? `?${s}` : ''}`;
}

function supportsWorkerPaths(href: string): boolean {
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]';
  } catch {
    return false;
  }
}

/** Build a shareable parcel link, using /p/<txid> on Worker-backed hosts for rich link previews. */
export function buildParcelShareUrl(txid: string, href?: string, recipient = false): string {
  const baseHref = href ?? (typeof location !== 'undefined' ? location.href : 'https://timechainexpress.com/');
  const cleanId = txid.toLowerCase();
  const suffix = recipient ? '?view=recipient' : '';
  if (supportsWorkerPaths(baseHref)) {
    const url = new URL(baseHref);
    return `${url.origin}/p/${cleanId}${suffix}`;
  }
  return new URL(`#/tx/${cleanId}${suffix}`, baseHref).href;
}

/** Build a shareable Time Machine link using /m on Worker-backed hosts for rich link previews. */
export function buildMomentShareUrl(
  q: { ts?: number; tz?: string; name?: string; height?: number },
  href?: string,
): string {
  const baseHref = href ?? (typeof location !== 'undefined' ? location.href : 'https://timechainexpress.com/');
  const params = new URLSearchParams();
  if (q.ts != null) params.set('ts', String(q.ts));
  if (q.tz) params.set('tz', q.tz);
  if (q.name) params.set('name', q.name.slice(0, 40));
  if (q.height != null) params.set('block', String(q.height));
  const qs = params.toString();
  if (supportsWorkerPaths(baseHref)) {
    const url = new URL(baseHref);
    return `${url.origin}/m${qs ? `?${qs}` : ''}`;
  }
  return new URL(buildFindHash(q), baseHref).href;
}
