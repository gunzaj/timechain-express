export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBinding;
}

const ORIGIN = 'https://timechainexpress.com';
const OG_IMAGE = `${ORIGIN}/og-preview.png`;
const TXID_RE = /^[0-9a-f]{64}$/i;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBtcCompact(sats: number): string {
  if (!Number.isFinite(sats) || sats <= 0) return '0 BTC';
  const btc = sats / 1e8;
  if (btc >= 1) return `${btc.toFixed(3).replace(/\.?0+$/, '')} BTC`;
  if (btc >= 0.001) return `${btc.toFixed(5).replace(/\.?0+$/, '')} BTC`;
  return `${Math.round(sats).toLocaleString('en-US')} sats`;
}

export interface MinimalTxSummary {
  totalSats: number;
  feeSats: number;
  confirmed: boolean;
  blockHeight: number | null;
}

export function summarizeMempoolTx(raw: unknown): MinimalTxSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const vout = Array.isArray(o.vout) ? o.vout : [];
  let totalSats = 0;
  for (const out of vout) {
    if (!out || typeof out !== 'object') continue;
    const rec = out as Record<string, unknown>;
    if (rec.scriptpubkey_type === 'op_return') continue;
    const val = Number(rec.value ?? 0);
    if (Number.isFinite(val) && val > 0) totalSats += val;
  }
  const feeSats = Number(o.fee ?? 0);
  const status = o.status && typeof o.status === 'object' ? (o.status as Record<string, unknown>) : null;
  const confirmed = Boolean(status?.confirmed);
  const heightNum = Number(status?.block_height);
  const blockHeight = confirmed && Number.isFinite(heightNum) && heightNum >= 0 ? Math.floor(heightNum) : null;
  return {
    totalSats,
    feeSats: Number.isFinite(feeSats) && feeSats >= 0 ? feeSats : 0,
    confirmed,
    blockHeight,
  };
}

export function buildParcelPreviewMeta(
  txid: string,
  summary: MinimalTxSummary | null,
  recipient: boolean,
): { title: string; description: string; targetHash: string } {
  const cleanId = txid.toLowerCase();
  const short = `${cleanId.slice(0, 8)}...${cleanId.slice(-6)}`;
  const targetHash = `/#/tx/${cleanId}${recipient ? '?view=recipient' : ''}`;

  if (!summary) {
    return {
      title: recipient
        ? 'Track your Bitcoin delivery · Timechain Express'
        : `Parcel ${short} · Timechain Express`,
      description: recipient
        ? 'Follow this Bitcoin payment in plain English on Timechain Express.'
        : 'Inspect this Bitcoin parcel in plain English on Timechain Express.',
      targetHash,
    };
  }

  const amount = formatBtcCompact(summary.totalSats);
  const statusText = summary.confirmed && summary.blockHeight != null
    ? `Delivered on Truck #${summary.blockHeight.toLocaleString('en-US')}`
    : 'Waiting at the depot';

  const title = recipient
    ? `Track your ${amount} delivery · ${statusText} · Timechain Express`
    : `${amount} · ${statusText} · Timechain Express`;

  const feeText = summary.feeSats > 0
    ? ` Postage paid: ${summary.feeSats.toLocaleString('en-US')} sats.`
    : '';
  const description = recipient
    ? `Simple Bitcoin delivery tracker for parcel ${short}.${feeText} Open to follow confirmation stamps.`
    : `Plain-English Bitcoin parcel ${short}.${feeText} Explained as delivery trucks on Timechain Express.`;

  return { title, description, targetHash };
}

export function buildMomentPreviewMeta(params: URLSearchParams): {
  title: string;
  description: string;
  targetHash: string;
} {
  const rawName = (params.get('name') ?? params.get('title') ?? '').trim().slice(0, 60);
  const rawBlock = (params.get('block') ?? params.get('height') ?? '').trim();
  const blockNum = /^\d+$/.test(rawBlock) ? Number(rawBlock) : null;
  const rawDate = (params.get('date') ?? '').trim().slice(0, 40);

  const hashParams = new URLSearchParams();
  const ts = params.get('ts');
  const tz = params.get('tz');
  if (ts && /^-?\d+$/.test(ts)) hashParams.set('ts', ts);
  if (tz) hashParams.set('tz', tz.slice(0, 50));
  if (rawName) hashParams.set('name', rawName.slice(0, 40));
  const qs = hashParams.toString();
  const targetHash = `/#/find${qs ? `?${qs}` : ''}`;

  const parts: string[] = [];
  if (rawName) parts.push(rawName);
  if (blockNum != null) parts.push(`Truck #${blockNum.toLocaleString('en-US')}`);
  parts.push('Timechain Express');

  const title = parts.length > 1
    ? parts.join(' · ')
    : 'Bitcoin Time Machine · Timechain Express';

  const description = rawDate
    ? `Bitcoin Time Machine keepsake for ${rawDate}. See which delivery truck carried that moment.`
    : 'Find the Bitcoin delivery truck that carried any moment in time on Timechain Express.';

  return { title, description, targetHash };
}

export function renderPreviewHtml(opts: {
  title: string;
  description: string;
  canonicalUrl: string;
  targetHash: string;
}): string {
  const t = escapeHtml(opts.title);
  const d = escapeHtml(opts.description);
  const u = escapeHtml(opts.canonicalUrl);
  const h = escapeHtml(opts.targetHash);
  const jsTarget = JSON.stringify(opts.targetHash).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${t}</title>
    <meta name="description" content="${d}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Timechain Express" />
    <meta property="og:title" content="${t}" />
    <meta property="og:description" content="${d}" />
    <meta property="og:url" content="${u}" />
    <meta property="og:image" content="${OG_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${t}" />
    <meta name="twitter:description" content="${d}" />
    <meta name="twitter:image" content="${OG_IMAGE}" />
    <meta http-equiv="refresh" content="0;url=${h}" />
  </head>
  <body style="font-family:system-ui,sans-serif;background:#F7F3E8;color:#2C2621;padding:32px;text-align:center;">
    <p>Opening Timechain Express...</p>
    <p><a href="${h}" style="color:#E87A24;font-weight:700;">Continue to Timechain Express</a></p>
    <script>window.location.replace(${jsTarget});</script>
  </body>
</html>`;
}

async function fetchTxSummary(txid: string): Promise<MinimalTxSummary | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`https://mempool.space/api/tx/${txid.toLowerCase()}`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return summarizeMempoolTx(data);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // /p/<txid> (and optional ?view=recipient)
    const parcelMatch = path.match(/^\/p\/([0-9a-f]{64})\/?$/i);
    if (parcelMatch && (request.method === 'GET' || request.method === 'HEAD')) {
      const txid = parcelMatch[1].toLowerCase();
      const recipient = url.searchParams.get('view') === 'recipient';
      const summary = TXID_RE.test(txid) ? await fetchTxSummary(txid) : null;
      const meta = buildParcelPreviewMeta(txid, summary, recipient);
      const html = renderPreviewHtml({
        title: meta.title,
        description: meta.description,
        canonicalUrl: `${ORIGIN}/p/${txid}${recipient ? '?view=recipient' : ''}`,
        targetHash: meta.targetHash,
      });
      return new Response(request.method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=120',
        },
      });
    }

    // /m?... (Time Machine keepsake share path)
    if ((path === '/m' || path === '/m/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const meta = buildMomentPreviewMeta(url.searchParams);
      const html = renderPreviewHtml({
        title: meta.title,
        description: meta.description,
        canonicalUrl: `${ORIGIN}/m${url.search}`,
        targetHash: meta.targetHash,
      });
      return new Response(request.method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=300',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
