export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  value: number;
  index: number;
}

/**
 * Squarified treemap layout. Values are laid out inside (x, y, w, h) with area
 * proportional to value. Returns one rect per value in input order.
 */
export function squarify(values: number[], x: number, y: number, w: number, h: number): Rect[] {
  const n = values.length;
  if (n === 0 || w <= 0 || h <= 0) return [];
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safe.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const area = w * h;
  const scaled = safe.map((v) => (v / total) * area);

  // Keep index mapping; sort descending by area (stable by original index).
  const order = scaled
    .map((v, i) => ({ v, i }))
    .filter((d) => d.v > 0)
    .sort((a, b) => b.v - a.v || a.i - b.i);

  const out: Rect[] = new Array(n);
  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;

  let start = 0;
  while (start < order.length) {
    const side = Math.min(rw, rh);
    const side2 = side * side;
    const rowStart = start;
    let rowEnd = start + 1;
    let rowSum = order[rowStart].v;
    // `order` is sorted descending, so max is always first and min is always last.
    const maxV = order[rowStart].v;
    let minV = maxV;
    let currentWorst = Math.max((side2 * maxV) / (rowSum * rowSum), (rowSum * rowSum) / (side2 * minV));

    while (rowEnd < order.length) {
      const nextV = order[rowEnd].v;
      const nextSum = rowSum + nextV;
      const nextSum2 = nextSum * nextSum;
      const nextWorst = Math.max((side2 * maxV) / nextSum2, nextSum2 / (side2 * nextV));
      if (nextWorst <= currentWorst) {
        rowSum = nextSum;
        minV = nextV;
        currentWorst = nextWorst;
        rowEnd += 1;
      } else {
        break;
      }
    }
    start = rowEnd;

    if (rw >= rh) {
      // Lay out row as a column on the left.
      const colW = rh > 0 ? rowSum / rh : 0;
      let cy = ry;
      for (let k = rowStart; k < rowEnd; k += 1) {
        const r = order[k];
        const itemH = colW > 0 ? r.v / colW : 0;
        out[r.i] = { x: rx, y: cy, w: colW, h: itemH, value: safe[r.i], index: r.i };
        cy += itemH;
      }
      rx += colW;
      rw -= colW;
    } else {
      // Lay out row horizontally along the top.
      const rowH = rw > 0 ? rowSum / rw : 0;
      let cx = rx;
      for (let k = rowStart; k < rowEnd; k += 1) {
        const r = order[k];
        const itemW = rowH > 0 ? r.v / rowH : 0;
        out[r.i] = { x: cx, y: ry, w: itemW, h: rowH, value: safe[r.i], index: r.i };
        cx += itemW;
      }
      ry += rowH;
      rh -= rowH;
    }
  }

  // Zero-value entries get a zero rect at the origin so output length matches input.
  for (let i = 0; i < n; i++) {
    if (!out[i]) out[i] = { x, y, w: 0, h: 0, value: safe[i], index: i };
  }
  return out;
}
