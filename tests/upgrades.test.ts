import { describe, expect, it } from 'vitest';
import { diagnoseQueue, tabTitleForPins, DEFAULT_TAB_TITLE } from '../src/lib/queue';
import { buildParcelShareUrl, buildMomentShareUrl, parseHash } from '../src/lib/router';
import { buildStatementCsv, normalizeSavedId, parseSavedAddresses, sanitizeLabel } from '../src/lib/savedAddresses';
import { PARCEL_SIZES, projectTestParcel, totalFeeSats } from '../src/lib/feePlanner';
import {
  buildMomentPreviewMeta,
  buildParcelPreviewMeta,
  escapeHtml,
  renderPreviewHtml,
  summarizeMempoolTx,
} from '../worker/index';
import type { MempoolBlock } from '../src/lib/types';

const SAMPLE_TXID = 'a'.repeat(64);

const projected: MempoolBlock[] = [
  { blockVSize: 1_000_000, nTx: 2400, totalFees: 5_000_000, medianFee: 8, feeRange: [5, 8, 15] },
  { blockVSize: 1_000_000, nTx: 2100, totalFees: 3_000_000, medianFee: 4, feeRange: [3, 4, 5] },
  { blockVSize: 900_000, nTx: 1800, totalFees: 1_800_000, medianFee: 2, feeRange: [1.5, 2, 3] },
];

describe('Upgrade 1: queue diagnosis and live tab title', () => {
  it('places a high-fee parcel on the next truck', () => {
    const diag = diagnoseQueue(10, projected, null);
    expect(diag.kind).toBe('next');
    expect(diag.truckIndex).toBe(0);
    expect(diag.behindQueue).toBe(false);
    expect(diag.nextTruckFloor).toBe(5);
    expect(diag.parcelsAhead).toBe(1200);
  });

  it('places a medium-fee parcel on projected truck #2 with parcels ahead', () => {
    const diag = diagnoseQueue(4, projected, null);
    expect(diag.kind).toBe('waiting');
    expect(diag.truckIndex).toBe(1);
    expect(diag.behindQueue).toBe(false);
    expect(diag.parcelsAhead).toBe(2400 + 1050);
  });

  it('marks very low-fee parcels as behind the visible queue', () => {
    const diag = diagnoseQueue(1, projected, null);
    expect(diag.kind).toBe('far');
    expect(diag.behindQueue).toBe(true);
    expect(diag.truckIndex).toBe(3);
    expect(diag.parcelsAhead).toBe(2400 + 2100 + 1800);
  });

  it('computes live tab title for waiting, confirming, and settled pins', () => {
    expect(tabTitleForPins([], {}, 900000)).toBe(DEFAULT_TAB_TITLE);
    expect(
      tabTitleForPins([SAMPLE_TXID], { [SAMPLE_TXID]: { status: { confirmed: false } } }, 900000),
    ).toBe('Waiting · Timechain Express');
    expect(
      tabTitleForPins(
        [SAMPLE_TXID],
        { [SAMPLE_TXID]: { status: { confirmed: true, block_height: 899999 } } },
        900000,
      ),
    ).toBe('2/6 · Timechain Express');
    expect(
      tabTitleForPins(
        [SAMPLE_TXID],
        { [SAMPLE_TXID]: { status: { confirmed: true, block_height: 899990 } } },
        900000,
      ),
    ).toBe(DEFAULT_TAB_TITLE);
    // Do not flash 1/6 for a confirmed parcel before tipHeight is loaded
    expect(
      tabTitleForPins(
        [SAMPLE_TXID],
        { [SAMPLE_TXID]: { status: { confirmed: true, block_height: 600000 } } },
        null,
      ),
    ).toBe(DEFAULT_TAB_TITLE);
  });
});

describe('Upgrade 2: recipient route and share URLs', () => {
  it('parses ?view=recipient on tx routes', () => {
    const r = parseHash(`#/tx/${SAMPLE_TXID}?view=recipient`);
    expect(r).toEqual({ name: 'tx', txid: SAMPLE_TXID, recipient: true });

    const normal = parseHash(`#/tx/${SAMPLE_TXID}`);
    expect(normal).toEqual({ name: 'tx', txid: SAMPLE_TXID });
  });

  it('uses /p/<txid> on production hosts and hash fallback on localhost', () => {
    expect(buildParcelShareUrl(SAMPLE_TXID, 'https://timechainexpress.com/#/', true)).toBe(
      `https://timechainexpress.com/p/${SAMPLE_TXID}?view=recipient`,
    );
    expect(buildParcelShareUrl(SAMPLE_TXID, 'http://127.0.0.1:4173/#/', true)).toBe(
      `http://127.0.0.1:4173/#/tx/${SAMPLE_TXID}?view=recipient`,
    );
    expect(buildMomentShareUrl({ ts: 1700000000, name: 'First Sats', height: 840000 }, 'https://timechainexpress.com/')).toBe(
      'https://timechainexpress.com/m?ts=1700000000&name=First+Sats&block=840000',
    );
  });
});

describe('Upgrade 3: Cloudflare Worker OG preview helpers', () => {
  it('summarizes a mempool tx excluding OP_RETURN outputs', () => {
    const summary = summarizeMempoolTx({
      fee: 1420,
      status: { confirmed: true, block_height: 981200 },
      vout: [
        { value: 47_800_000, scriptpubkey_type: 'v0_p2wpkh' },
        { value: 0, scriptpubkey_type: 'op_return' },
      ],
    });
    expect(summary).toEqual({
      totalSats: 47_800_000,
      feeSats: 1420,
      confirmed: true,
      blockHeight: 981200,
    });

    const meta = buildParcelPreviewMeta(SAMPLE_TXID, summary, false);
    expect(meta.title).toContain('0.478 BTC');
    expect(meta.title).toContain('981,200');
    expect(meta.targetHash).toBe(`/#/tx/${SAMPLE_TXID}`);
  });

  it('builds escaped HTML preview for /m keepsake links', () => {
    const meta = buildMomentPreviewMeta(new URLSearchParams('name=My+<First>+Sats&block=840000&ts=1713571767'));
    expect(meta.title).toContain('My <First> Sats');
    expect(meta.title).toContain('840,000');
    const html = renderPreviewHtml({
      title: meta.title,
      description: meta.description,
      canonicalUrl: 'https://timechainexpress.com/m?block=840000',
      targetHash: meta.targetHash,
    });
    expect(html).toContain(escapeHtml(meta.title));
    expect(html).toContain('og:image');
    expect(html).toContain('/#/find?');
    expect(html).toContain('Continue to Timechain Express');
  });

  it('escapes </script> inside inline script redirect target', () => {
    const html = renderPreviewHtml({
      title: 'Test',
      description: 'Desc',
      canonicalUrl: 'https://timechainexpress.com/m',
      targetHash: '/#/find?name=</script><script>alert(1)</script>',
    });
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html).toContain('\\u003c/script>');
  });
});

describe('Upgrade 5: saved addresses shelf and CSV statement', () => {
  it('parses, deduplicates, and sanitizes saved addresses', () => {
    const raw = JSON.stringify([
      { id: 'bc1qtest1', kind: 'address', label: '  Cold   storage ', addedAt: 10 },
      { id: 'bc1qtest1', kind: 'address', label: 'Duplicate', addedAt: 20 },
      { id: 'zpub123', kind: 'wallet', label: 'Kids stack', addedAt: 30 },
      { id: '', kind: 'address', label: 'Bad', addedAt: 40 },
    ]);
    const list = parseSavedAddresses(raw);
    expect(list).toHaveLength(2);
    expect(list[0].label).toBe('Cold storage');
    expect(sanitizeLabel('a'.repeat(80)).length).toBeLessThanOrEqual(48);

    // Bech32 addresses are case-insensitive; Base58 & XPUBs stay case-sensitive
    expect(normalizeSavedId('  BC1QTEST1  ', 'address')).toBe('bc1qtest1');
    expect(normalizeSavedId('1AbCdEf', 'address')).toBe('1AbCdEf');
    expect(normalizeSavedId('zpub6rFR', 'wallet')).toBe('zpub6rFR');
    const mixed = parseSavedAddresses(JSON.stringify([
      { id: 'BC1QTEST1', kind: 'address', label: 'Upper', addedAt: 10 },
      { id: 'bc1qtest1', kind: 'address', label: 'Lower', addedAt: 20 },
      { id: '1AbCd', kind: 'address', label: 'Base58 A', addedAt: 30 },
      { id: '1abcd', kind: 'address', label: 'Base58 B', addedAt: 40 },
    ]));
    expect(mixed.map((m) => m.id)).toEqual(['bc1qtest1', '1AbCd', '1abcd']);
  });

  it('builds RFC-4180 CSV with formula-injection protection', () => {
    const csv = buildStatementCsv([
      {
        date: '2026-12-28 12:00 UTC',
        status: 'Block #900000',
        direction: 'Received',
        amountBtc: '0.05000000',
        amountSats: 5000000,
        valueThen: '$4,200.00',
        valueToday: '$4,500.00',
        txid: '=CMD()',
      },
    ]);
    expect(csv).toContain('Date (UTC),Status,Direction,Amount (BTC)');
    expect(csv).toContain('"$4,200.00"');
    expect(csv).toContain("'=CMD()");

    // Guard -SUM(...) formulas while keeping plain negative numbers intact
    const negCsv = buildStatementCsv([
      {
        date: '2026-12-28 12:00 UTC',
        status: 'Block #900000',
        direction: 'Sent',
        amountBtc: '-0.05000000',
        amountSats: -5000000,
        valueThen: '-SUM(1,2)',
        valueToday: '$4,500.00',
        txid: 'tx1',
      },
    ]);
    expect(negCsv).toContain(',-0.05000000,-5000000,');
    expect(negCsv).toContain("' -SUM(1,2)".replace(' ', ''));
  });
});

describe('Upgrade 6: test parcel postage sandbox', () => {
  it('provides 3 size presets and projects truck placement', () => {
    expect(PARCEL_SIZES.map((p) => p.vbytes)).toEqual([140, 220, 620]);
    expect(totalFeeSats(5, 220)).toBe(1100);
    const proj = projectTestParcel(4, 220, projected, null);
    expect(proj.truckIndex).toBe(1);
    expect(proj.totalSats).toBe(880);
  });
});
