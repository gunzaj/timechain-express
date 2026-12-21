import { describe, expect, it, vi } from 'vitest';
import { drawCard, parcelDensity, renderPng, type CardInput } from '../src/lib/card';
import { TIME } from '../src/lib/timeCopy';

const input: CardInput = {
  name: 'W'.repeat(40), height: 840000, hash: 'a'.repeat(64),
  tz: 'Asia/Nicosia', blockTs: Date.UTC(2026, 6, 31, 22) / 1000,
  gapSeconds: 15, priceEur: 60000, nTx: 4500, miner: 'Pool A',
};

function recordingCanvas() {
  const lines: string[] = [];
  const fonts: string[] = [];
  const ctx = new Proxy({
    font: '',
    fillText(text: string) {
      lines.push(text);
      fonts.push(this.font);
    },
    measureText(text: string) {
      return { width: parseFloat(this.font.split(' ')[1]) * text.length * 0.9 };
    },
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  const canvas = {
    getContext: () => ctx,
    toBlob: (done: BlobCallback) => done(new Blob([], { type: 'image/png' })),
  } as unknown as HTMLCanvasElement;
  return { canvas, lines, fonts };
}

describe('keepsake layouts', () => {
  it.each([
    ['portrait', 900, 1200],
    ['landscape', 1200, 675],
  ] as const)('keeps the whole title and local postmark in %s', (format, w, h) => {
    for (const theme of ['parchment', 'airmail', 'sunny'] as const) {
      const { canvas, lines, fonts } = recordingCanvas();
      drawCard(canvas, { ...input, format, theme });
      expect([canvas.width, canvas.height]).toEqual([w, h]);
      const title = lines.filter(line => /^W+$/.test(line));
      expect(title.join('')).toBe(input.name);
      expect(fonts[lines.indexOf(title[0])]).toContain(format === 'portrait' ? '42px' : '34px');
      expect(lines).toEqual(expect.arrayContaining(['01 AUG 2026', 'TRUCK #840,000', 'Pool A', '4,500', TIME.price]));
      expect(lines.includes(TIME.air)).toBe(theme === 'airmail');
    }
  });

  it('omits unavailable details and respects the price switch', () => {
    for (const variation of [{ showPrice: false }, { blockTs: 1231006505 }, { priceEur: null }]) {
      const { canvas, lines } = recordingCanvas();
      drawCard(canvas, { ...input, name: '', miner: 'Unknown', ...variation });
      expect(lines).not.toContain(TIME.price);
      expect(lines).not.toContain(TIME.driver);
      expect(lines).not.toContain('Unknown');
      expect(lines.join(' ')).toContain(TIME.unnamed);
    }
  });

  it('leaves genesis and coinbase bays empty, preferring weight over count otherwise', () => {
    expect(parcelDensity({ ...input, height: 0 })).toBe(0);
    for (const nTx of [0, 1]) expect(parcelDensity({ ...input, nTx, fullness: 1 })).toBe(0);
    expect(parcelDensity({ ...input, fullness: 0.4 })).toBe(0.4);
    expect(parcelDensity(input)).toBe(1);
    expect(parcelDensity({ ...input, nTx: 10000 })).toBe(1);
  });

  it('waits for the three fonts before creating a PNG', async () => {
    const { canvas } = recordingCanvas();
    const createElement = vi.fn(() => canvas);
    const load = vi.fn(() => Promise.resolve([]));
    let ready!: () => void;
    vi.stubGlobal('document', { createElement, fonts: { load, ready: new Promise<void>(resolve => ready = resolve) } });
    try {
      const png = renderPng(input);
      expect(createElement).not.toHaveBeenCalled();
      expect(load.mock.calls).toEqual([['700 48px "Fraunces"'], ['600 24px "Figtree"'], ['600 24px "JetBrains Mono"']]);
      ready();
      expect((await png).type).toBe('image/png');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
